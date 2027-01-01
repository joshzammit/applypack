import { cleanEmployer } from '../employer';
import { stripHtml } from '../http';
import { placesNamed } from '../towns';
import type { NormalizedJob } from '../types';
import { safeDate } from './dates';
import type { FetchContext } from './fetch-context';
import { readListed, readPage, type OpenedMemory, type OpenedPage } from './listed-pages';
import { offerText, placeInNewCaledonia } from './new-caledonia';

/*
 * job.nc, New Caledonia's private job board (ADR 0070). No feed and no API:
 * a list of ten offers a page, each with its employer, town, date and the
 * first words, and a page per offer. robots.txt, read 2027-01-01: `/offres`
 * open to everyone, `Crawl-delay: 10`, no AI crawler named.
 */

const SITE = 'https://www.job.nc';
/** The pace the site asks for: ten seconds between two requests, the list's pages included. */
const GAP_MS = 10_000;
/** Nine pages on 2027-01-01. */
const MAX_LIST_PAGES = 15;
/** Offers one read may open: five minutes of the site's pace on the tick, two while somebody waits. */
const OPEN_CAP = { tick: 30, manual: 12 };

const memory: OpenedMemory = new Map();

export async function fetchJobNc(companyId: number, context: FetchContext): Promise<NormalizedJob[]> {
  const addresses = new Map<string, string>();
  return readListed(
    {
      source: 'job.nc',
      page: (n) => listPage(n, companyId, addresses),
      notes: addresses,
      open: async (job) => jobNcOffer(await readPage(job.url, GAP_MS), job.title, addresses.get(job.externalId)),
      memory,
      cap: OPEN_CAP,
    },
    context,
  );
}

/** The whole list, whatever the searches look for: the site's keyword search would only answer with fewer of the same offers. */
async function listPage(n: number, companyId: number, addresses: Map<string, string>): Promise<{ rows: NormalizedJob[]; more: boolean }> {
  const { jobs, more } = parseJobNcList(await readPage(`${SITE}/offres${n === 0 ? '' : `?page=${n}`}`, GAP_MS), companyId, addresses);
  // The site is never without an offer: a list nothing can be read off has changed its shape (gotcha 13).
  if (n === 0 && jobs.length === 0) throw new Error('job.nc: schema invalid — no offer could be read off the list');
  return { rows: jobs, more: more && n + 1 < MAX_LIST_PAGES };
}

const OFFER_LINK = /<a href="(\/offres\/([a-z0-9-]+))"[^>]*>([\s\S]*?)<\/a>/i;

/**
 * One page of the list: its offers, and whether another page follows. The
 * town of a row is the employer's address — an office in Païta for a mine in
 * the north — so it goes into `addresses` by the offer's id, and the offer
 * says where the job is once its page is read (`placeOf`).
 */
export function parseJobNcList(html: string, companyId: number, addresses: Map<string, string>): { jobs: NormalizedJob[]; more: boolean } {
  const jobs: NormalizedJob[] = [];
  for (const row of html.split(/<tr\b/i).slice(1)) {
    const titleCell = cell(row, 'title');
    const link = OFFER_LINK.exec(titleCell);
    const title = link ? stripHtml(link[3]!) : '';
    if (!link || title === '') continue;
    const facts = cell(row, 'field-nom-entreprise');
    const lines = stripHtml(facts);
    const address = said(lines, 'Lieu');
    if (address !== null) addresses.set(link[2]!, address);
    jobs.push({
      companyId,
      externalId: link[2]!,
      title,
      url: `${SITE}${link[1]!}`,
      ...placeInNewCaledonia(placesNamed(title, 'prose').join(', ')),
      description: stripHtml(titleCell.slice(link.index + link[0].length)),
      postedAt: safeDate(/\bcontent="([^"]+)"/.exec(facts)?.[1]),
      employer: cleanEmployer(said(lines, 'Posté par')),
    });
  }
  return { jobs, more: /<li class="pager-next\b/.test(html) };
}

/** The inside of a row's cell, by the name Drupal gives the field. */
function cell(row: string, field: string): string {
  const at = row.indexOf(`views-field-${field}`);
  if (at < 0) return '';
  const from = row.indexOf('>', at) + 1;
  const to = row.indexOf('</td>', from);
  return row.slice(from, to < 0 ? undefined : to);
}

/** "Lieu : NOUMEA" → "NOUMEA". */
function said(lines: string, label: string): string | null {
  const line = lines.split('\n').find((l) => l.startsWith(label) && l.slice(label.length).trimStart().startsWith(':'));
  return line?.slice(line.indexOf(':') + 1).trim() || null;
}

/** The head of an offer's page, each with its label: "Type de contrat : CDI". */
const HEAD_FIELDS = ['field-type-de-contrat-recherche', 'field-mobilite', 'field-secteur-recherche'];
/** The log-in link and the share buttons. */
const NOT_THE_OFFER: ReadonlySet<string> = new Set(['liens-offre', 'partager-l-offre']);
const FIELD_OPENS = '<div class="field field-name-';

/** The offer's own text, field by field with the site's labels, and where the job is; null for a page that is not an offer. */
export function jobNcOffer(html: string, title: string, address: string | undefined): OpenedPage | null {
  const end = html.indexOf('<!-- /.section, /#content -->');
  const page = end < 0 ? html : html.slice(0, end);
  const fields = page.split(FIELD_OPENS).slice(1);
  if (!fields.some((field) => /^field-votre-(?:mission|profil)\b/.test(field))) return null;
  const head = HEAD_FIELDS.map((name) => headField(page, name)).filter((line) => line !== '');
  const body = fields
    .filter((field) => !NOT_THE_OFFER.has(/^[a-z0-9-]*/.exec(field)![0]))
    .map((field) => FIELD_OPENS + field)
    .join('');
  const text = offerText(body).split('\n').filter((line) => line !== 'Voir la fiche complète').join('\n');
  return {
    description: [head.join('\n'), text].filter((part) => part !== '').join('\n\n'),
    ...placeInNewCaledonia(placeOf({ title, stated: said(head.join('\n'), 'Localisation'), text, address })),
  };
}

/**
 * Where the job is, from the surest words to the least sure: a town in the
 * title ("… - La Foa/Boulouparis"), the place the page states ("Nord"), which
 * most offers leave out, and at last the towns the text names beside the
 * employer's address.
 */
function placeOf(offer: { title: string; stated: string | null; text: string; address: string | undefined }): string {
  const inTitle = placesNamed(offer.title, 'prose');
  if (inTitle.length > 0) return inTitle.join(', ');
  return offer.stated ?? [...placesNamed(offer.text, 'prose'), ...(offer.address === undefined ? [] : [offer.address])].join(', ');
}

function headField(page: string, name: string): string {
  const at = page.indexOf(`<div class="views-field views-field-${name}`);
  return at < 0 ? '' : stripHtml(page.slice(at, page.indexOf('</div>', at))).replace(/\s+/g, ' ');
}
