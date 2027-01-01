import { z } from 'zod';
import type { NormalizedJob } from '../types';
import { safeDate } from './dates';
import type { FetchContext } from './fetch-context';
import { NOTHING_TO_STORE, readListed, readPage, type OpenedMemory, type OpenedPage } from './listed-pages';
import { placeInNewCaledonia } from './new-caledonia';

/*
 * The job section of annonces.nc, New Caledonia's classified ads (ADR 0070).
 * Every page carries its content as JSON: the thirty newest ads on the
 * section's front, fifty an answer from its keyword search, and one page per
 * ad with the text. robots.txt, read 2027-01-01, opens everything; the site's
 * terms do not (docs/adr/0070) — which is why this source asks for little:
 * the newest ads and the searches' own words, never the whole section.
 *
 * Anyone posts here, so half of what it lists is people offering their work.
 * Those ads are left out, and nothing about who posted an ad is read.
 */

const SITE = 'https://annonces.nc';
const GAP_MS = 1_000;
/** Keyword searches one read makes. */
const MAX_SEARCHES = 8;
/** An ad older than this is one nobody took down; the keyword search still finds those of three years ago. */
const MAX_AD_AGE_DAYS = 90;
/** Ads one read may open: on the tick, and while somebody waits. */
const OPEN_CAP = { tick: 40, manual: 30 };
const DAY_MS = 24 * 60 * 60 * 1000;

const memory: OpenedMemory = new Map();

export async function fetchAnnoncesNc(companyId: number, context: FetchContext): Promise<NormalizedJob[]> {
  const words = (context.titleWords ?? []).slice(0, MAX_SEARCHES);
  return readListed(
    {
      source: 'annonces.nc',
      page: (n) => listPage(n, companyId, words, context.now ?? new Date()),
      query: words.join('\n'),
      open: async (job) => annoncesNcAd(await readPage(job.url, GAP_MS)),
      memory,
      cap: OPEN_CAP,
    },
    context,
  );
}

/** The newest ads first, then what the site finds for each of the searches' words. */
async function listPage(n: number, companyId: number, words: readonly string[], now: Date): Promise<{ rows: NormalizedJob[]; more: boolean }> {
  const word = n === 0 ? null : words[n - 1]!;
  const url = word === null ? `${SITE}/embauche` : `${SITE}/embauche/search?query=${encodeURIComponent(word)}`;
  const { jobs, listed } = parseAnnoncesNcList(await readPage(url, GAP_MS), companyId, now);
  // The front always shows ads: none there is the page changing shape (gotcha 13).
  if (word === null && listed === 0) throw new Error('annonces.nc: schema invalid — no ad could be read off the list');
  return { rows: jobs, more: n < words.length };
}

const listSchema = z.object({ props: z.object({ posts: z.object({ data: z.array(z.unknown()) }) }) });
const rowSchema = z.object({
  id: z.number().int(),
  title: z.string().trim().min(1),
  slug: z.string().regex(/^[a-z0-9-]+$/i),
  published_at: z.string(),
  locality: z.object({ name: z.string() }).nullish(),
});

/** One page of ads: how many it lists, and the ones that may be a job offer and are recent enough to be one still. */
export function parseAnnoncesNcList(html: string, companyId: number, now: Date): { listed: number; jobs: NormalizedJob[] } {
  const parsed = listSchema.safeParse(pageData(html));
  if (!parsed.success) throw new Error(`annonces.nc: schema invalid — ${parsed.error.message}`);
  const rows = parsed.data.props.posts.data.flatMap((raw) => {
    const row = rowSchema.safeParse(raw);
    return row.success ? [row.data] : [];
  });
  const oldest = now.getTime() - MAX_AD_AGE_DAYS * DAY_MS;
  return {
    listed: rows.length,
    jobs: rows
      .filter((row) => !(Date.parse(row.published_at) < oldest) && !offersOwnWork(row.title))
      .map((row) => ({
        companyId,
        externalId: String(row.id),
        title: row.title.replace(/\s+/g, ' '),
        url: `${SITE}/embauche/posts/${row.slug}`,
        ...placeInNewCaledonia(row.locality?.name),
        description: '',
        postedAt: safeDate(row.published_at),
        employer: null,
      })),
  };
}

const adSchema = z.object({
  props: z.object({
    post: z.object({
      title: z.string(),
      description: z.string(),
      fields: z.array(z.object({ label: z.string(), value: z.string().nullish() })).catch([]),
    }),
  }),
});

/** The ad's text and the facts beside it (contract, experience, diploma); nothing to store when a person offers their own work. */
export function annoncesNcAd(html: string): OpenedPage | typeof NOTHING_TO_STORE | null {
  const parsed = adSchema.safeParse(pageData(html));
  if (!parsed.success) return null;
  const { title, description, fields } = parsed.data.props.post;
  if (offersOwnWork(title, description)) return NOTHING_TO_STORE;
  const facts = fields.flatMap(({ label, value }) => (value ? [`${label} : ${value}`] : []));
  return { description: [description.trim(), facts.join('\n')].filter((part) => part !== '').join('\n\n') };
}

/** The JSON the site's pages are drawn from; undefined when a page carries none. */
function pageData(html: string): unknown {
  const at = html.indexOf(' data-page');
  const from = html.indexOf('>', at) + 1;
  const to = html.indexOf('</script>', from);
  if (at < 0 || from === 0 || to < 0) return undefined;
  try {
    return JSON.parse(html.slice(from, to));
  } catch {
    return undefined;
  }
}

/** What somebody looks for when it is work for themselves: right after the verb, with nothing but small words between. */
const SEEKS_WORK = new RegExp(
  '\\b(?:re)?cherche (?:(?:actuellement|activement|active|urgente?|urgemment) )*'
    + "(?:(?:une?|l[ea]|de|du|des|toute?|nouvel|nouvelle|nouveau|petits?) |[ld]' ?)*"
    + '(?:emplois?|travail|boulots?|jobs?|postes?|cdi|cdd|contrats?|heures|opportunite\\w*|stage|alternance|logement)\\b'
    + '|\\btrouver un (?:emploi|travail|poste|cdi|cdd)\\b|\\bcompleter mes heures\\b',
);
/** "Dev web disponible" is a person; "poste disponible" and "recherche vendeuse disponible le samedi" are not. */
const AVAILABLE = /\bdisponible\b/;
const NOT_A_PERSON = /\b(?:postes?|emplois?|contrats?|(?:re)?cherche)\b/;
/** A person who introduces themselves, or sells an hour of theirs. */
const OFFERS_SERVICE = /\bje m'appelle\b|\bmes (?:services|prestations|tarifs)\b|\bprenez (?:rdv|rendez-vous)\b/;
/** The words of somebody who hires. One of them, and the ad stays: a lost offer costs more than an ad too many. */
const HIRES =
  /\brecrut(?:e|ons|ement)\b|\b(?:re)?cherchons\b|\brejoignez\b|\brejoindre notre\b|\bvos missions\b|\bvotre (?:mission|profil|cv|candidature)\b|\bprofil recherche\b|\ba pourvoir\b|\bpour postuler\b|\benvoyer (?:un )?cv\b|\bcv (?:et|\+) lettre\b/;
/** Who is looking for whom is said at the top of an ad. */
const TOP_CHARS = 500;

/**
 * Whether an ad is somebody offering their own work rather than a job: "je
 * recherche un emploi", "technicien informatique cherche emploi d'appoint",
 * "dev web disponible". Written on the sixty ads of 2027-01-01, half of them
 * of this kind. An ad that says neither is kept, and the classifier reads it.
 */
export function offersOwnWork(title: string, text = ''): boolean {
  const heading = plain(title);
  const body = plain(text);
  if (HIRES.test(heading) || HIRES.test(body)) return false;
  if (SEEKS_WORK.test(heading) || (AVAILABLE.test(heading) && !NOT_A_PERSON.test(heading))) return true;
  if (SEEKS_WORK.test(body.slice(0, TOP_CHARS)) || OFFERS_SERVICE.test(body)) return true;
  // "Je suis assistante indépendante, je vous aide…": in the first person, and looking for nobody.
  return /\bje suis\b/.test(body) && !/\b(?:re)?cherche\b/.test(body);
}

/** Small letters, no accents, one kind of apostrophe and of space — as these ads are typed in a hurry. */
function plain(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ');
}
