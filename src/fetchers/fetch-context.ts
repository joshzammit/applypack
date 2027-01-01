import { frenchSearchWords } from '../french-titles';
import type { SourceKeys } from '../source-keys';
import type { NormalizedJob } from '../types';
import type { KeptList } from './kept-list';

/**
 * What every fetcher may know about the searches that are running (plan
 * §4.2, stage 3a): the union of their places. A source with a geo filter
 * asks for those places instead of the whole world; a source without one
 * ignores the context. Pure — the wrapper in index.ts builds it once per
 * tick from the active, non-blank profiles.
 */

export interface FetchContext {
  /** ISO-2 codes every running search hunts in, once each. */
  countries: string[];
  /** Group codes (EU, EUROPE, WORLDWIDE, …), once each. */
  regions: string[];
  /** The keyed sources' credentials (ADR 0034), loaded once per tick; absent = none pasted. */
  keys?: SourceKeys;
  /** True for the dashboard's "Fetch now": a source polled on a cadence asks anyway. */
  manual?: boolean;
  /** When the tick runs — for sources polled on a cadence. */
  now?: Date;
  /** False while fetching is paused: a source that needs a model to read a row leaves it for later (ADR 0062). Absent = true. */
  scoring?: boolean;
  /** The rules a folder's rows are judged under (datasets/folder-scan.ts:rulesKey, #448). */
  rulesKey?: string;
  /** What the running searches of its place look for, once each, in the site's language: what a site is asked when it answers a keyword (ADR 0070). */
  titleWords?: readonly string[];
  /**
   * Which rows of a list that carries no text are worth opening, by their
   * ids: new to this install, and admitted by a search as the tick will judge
   * them (jobs/listed-rows.ts). Absent = every row.
   */
  worthOpening?: (rows: readonly NormalizedJob[]) => Promise<ReadonlySet<string>>;
  /** The source's list as its row kept it, and where this read leaves it for the next (listed-pages.ts). Absent = read whole. */
  list?: { kept: unknown; keep: (list: KeptList) => Promise<void> };
}

export const EMPTY_CONTEXT: FetchContext = { countries: [], regions: [] };

/**
 * The searches' title words, what each role is called before the stack it
 * needs, in the searches' order. Case is not a difference. The one site that
 * is asked by keyword is in French, so a role goes out as its trade's French
 * word (ADR 0072).
 */
export function searchTitleWords(profiles: readonly { roleTypes: string[]; stackRequired: string[] }[]): string[] {
  const words = new Map<string, string>();
  for (const word of [...profiles.flatMap((p) => p.roleTypes).flatMap(frenchSearchWords), ...profiles.flatMap((p) => p.stackRequired)]) {
    const clean = word.trim();
    const key = clean.toLowerCase();
    if (clean !== '' && !words.has(key)) words.set(key, clean);
  }
  return [...words.values()];
}

/**
 * The union of the searches' places. One search that hunts anywhere (no
 * countries, no regions, or WORLDWIDE) makes the whole context "anywhere" —
 * a geo filter would hide rows that search wants.
 */
export function searchPlaces(
  profiles: readonly { countries: string[]; regions: string[] }[],
): FetchContext {
  const countries = new Set<string>();
  const regions = new Set<string>();
  for (const p of profiles) {
    const anywhere = (p.countries.length === 0 && p.regions.length === 0) || p.regions.includes('WORLDWIDE');
    if (anywhere) return EMPTY_CONTEXT;
    for (const c of p.countries) countries.add(c);
    for (const r of p.regions) regions.add(r);
  }
  return { countries: [...countries], regions: [...regions] };
}
