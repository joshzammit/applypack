import { cleanEmployer } from '../employer';
import { decodeHtmlEntities, stripHtml } from '../http';
import { placesNamed } from '../towns';
import type { NormalizedJob } from '../types';
import { safeDate } from './dates';
import type { FetchContext } from './fetch-context';
import { readListed, readPage, type OpenedMemory, type OpenedPage } from './listed-pages';
import { listedInFull } from './listing';
import { NOUMEA_OFFSET, offerText, placeInNewCaledonia } from './new-caledonia';

/*
 * The offers of the South Province's employment office (DEL) on
 * province-sud.nc (ADR 0070): the public search the site's own page runs,
 * fifty offers a page with their date and first words, and a page per offer.
 * robots.txt, read 2027-01-01: `/searchweb/` and `/boostweb/` open, no pace
 * asked for, no AI crawler named.
 */

const SITE = 'https://www.province-sud.nc';
/** The category's own name, spelled as the site's page spells it in the address. */
const CATEGORY = 'Offres%20d%27emploi%20/%20Stages';
const PAGE_ROWS = 50;
/** Eight pages on 2027-01-01, 392 offers. */
const MAX_LIST_PAGES = 12;
const GAP_MS = 1_000;
/** Offers one read may open: on the tick, and while somebody waits. */
const OPEN_CAP = { tick: 60, manual: 40 };

const memory: OpenedMemory = new Map();

export async function fetchProvinceSud(companyId: number, context: FetchContext): Promise<NormalizedJob[]> {
  const totals = new Set<number | null>();
  return readListed(
    {
      source: 'province-sud.nc',
      page: (n) => listPage(n, companyId, totals),
      // The pages state how many offers there are, so a read that met every one of them is proof of what is gone (listing.ts).
      whole: (met) => {
        if (totals.size === 1 && totals.has(met)) listedInFull(companyId);
      },
      open: async (job) => provinceSudOffer(await readPage(job.url, GAP_MS)),
      memory,
      cap: OPEN_CAP,
    },
    context,
  );
}

function listUrl(page: number): string {
  return `${SITE}/searchweb/searchweb/DocSolr?categorieGenerale=${CATEGORY}&limit=${PAGE_ROWS}&page=${page}&start=${page * PAGE_ROWS}&_responseMode=html`;
}

/** The whole list, whatever the searches look for: the site's keyword search would only answer with fewer of the same offers. */
async function listPage(n: number, companyId: number, totals: Set<number | null>): Promise<{ rows: NormalizedJob[]; more: boolean }> {
  const { jobs, rows, total } = parseProvinceSudList(await readPage(listUrl(n), GAP_MS), companyId);
  // The site is never without an offer: a list nothing can be read off has changed its shape (gotcha 13).
  if (n === 0 && jobs.length === 0) throw new Error('province-sud.nc: schema invalid — no offer could be read off the list');
  totals.add(total);
  return { rows: jobs, more: rows === PAGE_ROWS && n + 1 < MAX_LIST_PAGES };
}

/** One page of the list: its offers, how many rows it drew, and the total the site states. */
export function parseProvinceSudList(html: string, companyId: number): { jobs: NormalizedJob[]; rows: number; total: number | null } {
  const articles = html.split(/<article\b/i).slice(1);
  const jobs: NormalizedJob[] = [];
  for (const article of articles) {
    const id = /href="\/boostweb\/boost\/offre\/OffreArticle\/(OF-[0-9-]+)"/.exec(article)?.[1];
    const title = stripHtml(tag(article, 'h2')).replace(/\s*\(OF-[0-9-]+\)\s*$/, '').replace(/\s+/g, ' ');
    if (id === undefined || title === '') continue;
    const day = /(\d{2})\/(\d{2})\/(\d{4})/.exec(tag(article, 'time'));
    jobs.push({
      companyId,
      externalId: id,
      title,
      url: `${SITE}/boostweb/boost/offre/OffreArticle/${id}`,
      // The town is at the end of the offer's summary, and the list draws only its first words.
      ...placeInNewCaledonia(null),
      description: stripHtml(tag(article, 'p')),
      postedAt: safeDate(day && `${day[3]}-${day[2]}-${day[1]}T00:00:00${NOUMEA_OFFSET}`),
      employer: null,
    });
  }
  const stated = /count-result-total[\s\S]{0,400}?(\d+)\s*r[ée]sultat/i.exec(html)?.[1];
  return { jobs, rows: articles.length, total: stated === undefined ? null : Number(stated) };
}

/** The inside of the first `<name>` in a piece of a page. */
function tag(html: string, name: string): string {
  const opens = new RegExp(`<${name}\\b[^>]*>`, 'i').exec(html);
  if (!opens) return '';
  const from = opens.index + opens[0].length;
  const to = html.indexOf(`</${name}>`, from);
  return html.slice(from, to < 0 ? undefined : to);
}

const PANEL_OPENS = '<div class="panel panel-default panel-boost-';
/** The offer's number, which its address carries, and who hires, which has a field of its own. */
const NOT_IN_THE_TEXT: ReadonlySet<string> = new Set(['numero', 'employeur']);

/** The office ends a summary with the place: "… ; CDI à temps complet - NOUMÉA (Magenta)". 127 of 130 offers, read 2027-01-01. */
const SUMMARY_END = 120;

/**
 * The offer's panels with the site's headings, its place, and the employer
 * when the office names one. Null for a page without them: the site walks a
 * visitor who is not signed in through a silent sign-in of its own, and a hop
 * that went wrong answers 200 with an empty frame.
 */
export function provinceSudOffer(html: string): OpenedPage | null {
  const panels = html.split(PANEL_OPENS).slice(1).map((panel) => ({ name: /^[a-z-]*/.exec(panel)![0], html: PANEL_OPENS + panel }));
  const texts = panels
    .filter(({ name }) => !NOT_IN_THE_TEXT.has(name))
    .map((panel) => ({ name: panel.name, lines: offerText(panel.html).split('\n').filter((line) => line !== '') }));
  const summary = texts.find(({ name }) => name === 'resume')?.lines.slice(1).join(' ');
  // The heading alone is a panel nobody filled in.
  if (!summary) return null;
  const [employer, town, ...more] = employerLines(panels.find(({ name }) => name === 'employeur')?.html ?? '');
  const places = placesNamed(summary.slice(-SUMMARY_END), 'place');
  return {
    description: texts.map(({ lines }) => lines.join('\n')).join('\n\n'),
    employer: cleanEmployer(employer),
    ...placeInNewCaledonia(places.length > 0 ? places.join(', ') : more.length === 0 ? town : null),
  };
}

/** The employer's panel holds a name and a town as two lines of plain text, with no tag between them. */
function employerLines(panel: string): string[] {
  const at = panel.indexOf('panel-body');
  if (at < 0) return [];
  return decodeHtmlEntities(panel.slice(panel.indexOf('>', at) + 1).replace(/<[^>]*>/g, '\n'))
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
}
