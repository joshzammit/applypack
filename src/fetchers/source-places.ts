import type { AtsType } from '@prisma/client';
import { isBlankProfile } from '../profile-guards';
import { isAggregator } from '../web/source-groups';

/*
 * Which sources a walk asks, by where the searches hunt (ADR 0070). Pure.
 *
 * Some places have a job market of their own, on sites of their own, that no
 * listing of remote or European roles carries. Two rules follow:
 *
 * 1. Such a place's sites are asked only for a search that names the place.
 *    A group that merely holds it (APAC, WORLDWIDE) is not a wish to live
 *    there, and an install that never names it never makes the request.
 * 2. When every search names such places and nothing else, the listings of
 *    the rest of the world are left alone: they carry nothing from there, and
 *    everything they answer would be somebody else's country.
 *
 * What the user added themselves — a company's board, a feed, a careers page,
 * a folder — is read as before, whatever the searches say: they chose it.
 */

/** A job site that lists one place only: the place, and the row every install has for it. */
interface LocalBoard {
  place: string;
  atsType: Extract<AtsType, 'JOBNC' | 'PROVINCESUD' | 'ANNONCESNC'>;
  atsToken: string;
  name: string;
  careerUrl: string;
}

export const LOCAL_BOARDS: readonly LocalBoard[] = [
  { place: 'NC', atsType: 'JOBNC', atsToken: 'jobnc', name: 'job.nc', careerUrl: 'https://www.job.nc/offres' },
  {
    place: 'NC',
    atsType: 'PROVINCESUD',
    atsToken: 'provincesud',
    name: 'Province Sud (DEL)',
    careerUrl: "https://www.province-sud.nc/recherche?categorieGenerale=Offres%20d'emploi%20/%20Stages",
  },
  { place: 'NC', atsType: 'ANNONCESNC', atsToken: 'annoncesnc', name: 'annonces.nc', careerUrl: 'https://annonces.nc/embauche' },
];

const PLACES_WITH_BOARDS: ReadonlySet<string> = new Set(LOCAL_BOARDS.map((board) => board.place));

/** The place a source is about, when it is about one. */
function placeOf(atsType: string): string | null {
  return LOCAL_BOARDS.find((board) => board.atsType === atsType)?.place ?? null;
}

/** Whether this source lists one place only. */
export function isLocalBoard(atsType: string): boolean {
  return placeOf(atsType) !== null;
}

/** What the searches' places mean for the sources. */
export interface SourceScope {
  /** Places with sites of their own that some search names, once each. */
  named: readonly string[];
  /** Every search names such places and nothing else, so only their sites are asked. */
  localOnly: boolean;
}

export function sourceScope(searches: readonly { countries: readonly string[]; regions: readonly string[] }[]): SourceScope {
  const named = new Set(searches.flatMap((s) => s.countries.filter((code) => PLACES_WITH_BOARDS.has(code))));
  const localOnly = searches.length > 0
    && searches.every((s) => s.countries.length > 0 && s.regions.length === 0 && s.countries.every((code) => PLACES_WITH_BOARDS.has(code)));
  return { named: [...named], localOnly };
}

/**
 * The scope of the running searches. A blank one is left out, as it is when
 * postings are judged — unless every search is blank: a new one says where it
 * hunts before it says for what.
 */
export function runningScope(
  active: readonly { countries: readonly string[]; regions: readonly string[]; stackRequired: string[]; roleTypes: string[] }[],
): SourceScope {
  const usable = active.filter((search) => !isBlankProfile(search));
  return sourceScope(usable.length > 0 ? usable : active);
}

/**
 * A search that looks only in such a place and takes remote work alone, as a
 * new search does until somebody says otherwise. The jobs on its sites are
 * done there: of 123 read whole on 2027-01-01, three so much as named remote
 * work. Every verdict would be a location mismatch, so the page that saves
 * such a search says it.
 */
export function remoteOnlyThere(search: { countries: readonly string[]; regions: readonly string[]; workplace: readonly string[] }): boolean {
  return sourceScope([search]).localOnly && search.workplace.length > 0 && search.workplace.every((w) => w === 'REMOTE');
}

/** The searches that name a place with sites of its own: such a site is asked their words and nobody else's. */
export function searchesWithLocalBoards<S extends { countries: readonly string[] }>(searches: readonly S[]): S[] {
  return searches.filter((search) => search.countries.some((code) => PLACES_WITH_BOARDS.has(code)));
}

/** Whether a walk asks this kind of source at all. */
export function askedFor(atsType: string, scope: SourceScope): boolean {
  const place = placeOf(atsType);
  if (place !== null) return scope.named.includes(place);
  return !(scope.localOnly && isAggregator({ atsType }));
}
