import { HttpError, fetchWithRetry, sleep } from '../http';
import { logger } from '../logger';
import type { NormalizedJob } from '../types';
import { readDetails } from './detail-memory';
import type { FetchContext } from './fetch-context';
import { keepList, keptJob, readKeptList } from './kept-list';

/*
 * A job site read the way a person reads it (ADR 0070): the list page by
 * page, then the pages of the postings worth opening, one at a time, at the
 * pace the site asks for. Four rules:
 *
 * 1. Only a posting that is new here and that a search's words admit is
 *    opened — `FetchContext.worthOpening`, the very gate the tick asks before
 *    it stores a row. A site of a small place is not read whole for one search.
 * 2. A posting goes out with its text or marked `unread`, and an unread one is
 *    never stored: a stored row is never read again, so an excerpt stored
 *    once would be all the classifier ever saw of it (#658).
 * 3. One read opens a bounded number of pages. The rest wait for the next.
 * 4. Somebody waiting is given what is new: the list is asked for from the top
 *    down to the first posting the last read knew (kept-list.ts). The tick,
 *    which nobody waits for, reads it whole.
 */

/** Pages on a slow line, one of them behind three hops: longer than a feed gets. */
const PAGE_TIMEOUT_MS = 20_000;
/**
 * The page a visitor sees, and nothing else. Asked for "anything", the South
 * Province's site answers with an offer's record instead, the employer and
 * the contact in it — which its page withholds from a visitor who has not
 * signed in, and which are the site's to give. Asked in no language, it
 * writes "boostweb.offreDetails.resumeLbl" where the page says "Résumé".
 */
const AS_A_VISITOR = { Accept: 'text/html', 'Accept-Language': 'fr' };

/** When each site may be asked again. The process's own: one fetch runs at a time (jobs/fetch-lock.ts). */
const askAgainAt = new Map<string, number>();

/** One page of a site as text, `gapMs` or more after the site's last answer to us, a failed one included. */
export async function readPage(url: string, gapMs: number): Promise<string> {
  const { host } = new URL(url);
  const wait = (askAgainAt.get(host) ?? 0) - Date.now();
  if (wait > 0) await sleep(wait);
  try {
    const resp = await fetchWithRetry(url, { timeoutMs: PAGE_TIMEOUT_MS, minRetryDelayMs: gapMs, init: { headers: AS_A_VISITOR } });
    // A site may walk its reader through hops of its own; somewhere else there is no posting of its to read.
    const landed = new URL(resp.url || url).host;
    if (landed !== host) throw new Error(`${host}: the read was sent away to ${landed}`);
    return await resp.text();
  } finally {
    askAgainAt.set(host, Date.now() + gapMs);
  }
}

/** What a posting's own page adds to its row in the list: the text, and the facts the list lacks. */
export type OpenedPage = Pick<NormalizedJob, 'description'> & Partial<Pick<NormalizedJob, 'employer' | 'location' | 'locationHints'>>;

/** A page with nothing to store on it: taken down since it was listed, or no job offer at all. It is not asked for again. */
export const NOTHING_TO_STORE = 'nothing-to-store';

type Opened = OpenedPage | typeof NOTHING_TO_STORE;

/** Pages read in this process whose rows were not stored yet, by posting id (fetchers/detail-memory.ts). */
export type OpenedMemory = Map<string, Opened>;

/** The answers that say a listed posting is gone, not that the site is failing. */
const GONE: ReadonlySet<number> = new Set([403, 404, 410]);

export interface ListedSite {
  /** The site's name in the log. */
  source: string;
  /** One page of the list, newest first, counted from 0, and whether another follows — asked for only as far as the read goes. */
  page: (n: number) => Promise<{ rows: readonly NormalizedJob[]; more: boolean }>;
  /** What the list is asked with, on a site asked by keyword after its first page: a list kept under other words is another list. */
  query?: string;
  /** What the list says of a posting beyond its row, by id, for `open` to read; kept with the row. */
  notes?: Map<string, string>;
  /** Every page was read, top to end, and met this many postings. */
  whole?: (met: number) => void;
  /** One posting's page, or null when the answer is not one. */
  open: (job: NormalizedJob) => Promise<Opened | null>;
  memory: OpenedMemory;
  /** Postings one read may open: on the tick, and while somebody waits for the answer. */
  cap: { tick: number; manual: number };
}

/** Every posting the read met, each with its text or marked `unread`; one whose page had nothing to store is left out. */
export async function readListed(site: ListedSite, context: FetchContext): Promise<NormalizedJob[]> {
  const began = new Date();
  const cap = context.manual ? site.cap.manual : site.cap.tick;
  const listed = new Map<string, NormalizedJob>();
  const wanted: string[] = [];
  const meet = async (rows: readonly NormalizedJob[]): Promise<void> => {
    // A posting put up while the list is read moves the others down: the next page repeats one.
    const met: NormalizedJob[] = [];
    for (const job of rows) {
      if (listed.has(job.externalId)) continue;
      listed.set(job.externalId, job);
      met.push(job);
    }
    const open = context.worthOpening ? await context.worthOpening(met) : null;
    for (const { externalId } of met) if (open === null || open.has(externalId)) wanted.push(externalId);
  };

  const query = site.query ?? '';
  const kept = context.manual ? readKeptList(context.list?.kept, query, began) : null;
  const known = new Set(kept?.rows.map(({ id }) => id));
  let joined = false;
  let asked = 0;
  let next: number | null = 0;
  // Somebody is waiting: the list is read no further than this read can open.
  while (next !== null && !(context.manual && wanted.length >= cap)) {
    const { rows, more } = await site.page(next);
    asked++;
    await meet(rows);
    next = more ? next + 1 : null;
    const oldest = rows.at(-1);
    // What a keyword finds is a list of its own: on a site asked by keyword, the first page alone says what is new.
    const inOrder = site.query === undefined || asked === 1;
    if (!kept || joined || !inOrder || !oldest || !known.has(oldest.externalId)) continue;
    // Everything below this page was in the list the last read left: on with the page that one stopped at.
    joined = true;
    for (const { id, note } of kept.rows) if (note !== undefined) site.notes?.set(id, note);
    await meet(kept.rows.map((row) => keptJob(row, oldest.companyId)));
    next = next === null || kept.next === null ? null : Math.max(next, kept.next);
  }
  if (next === null && !joined) site.whole?.(listed.size);
  await context.list?.keep(
    keepList({
      query,
      readAt: kept && joined ? kept.readAt : began.toISOString(),
      next,
      jobs: listed.values(),
      notes: site.notes ?? new Map(),
      began: began.getTime(),
    }),
  );

  const read = await readDetails(site.memory, wanted, (id) => openPosting(site, listed.get(id)!), { cap, delayMs: 0, source: site.source });
  logger.info({ source: site.source, asked, listed: listed.size, wanted: wanted.length, opened: read.requested, waiting: read.waiting }, 'listed-pages: site read');
  return [...listed.values()].flatMap((job) => {
    const page = read.details.get(job.externalId);
    if (page === NOTHING_TO_STORE) return [];
    return page === undefined ? { ...job, unread: true } : { ...job, ...page };
  });
}

async function openPosting(site: ListedSite, job: NormalizedJob): Promise<Opened | null> {
  try {
    return await site.open(job);
  } catch (err) {
    if (err instanceof HttpError && GONE.has(err.status)) return NOTHING_TO_STORE;
    throw err;
  }
}
