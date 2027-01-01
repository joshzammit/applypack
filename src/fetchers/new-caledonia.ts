import { stripHtml } from '../http';
import { parseLocation } from '../location';
import { placesNamed } from '../towns';
import type { NormalizedJob } from '../types';

/* What the job sites of New Caledonia have in common (ADR 0070). Pure. */

/** Nouméa's clock, all year: a date with no time on these sites is a day there. */
export const NOUMEA_OFFSET = '+11:00';

/**
 * A word whose first letter is styled apart from the rest, as a text pasted
 * from Word arrives: `a<span>ssurer`. A visitor reads "assurer"; `stripHtml`
 * leaves a space where an inline tag stood between two letters. Not after a
 * "/": the F of "H/F" is no word's first letter.
 */
const CUT_WORD_RE = /(?<=(?<![\p{L}\p{N}/])\p{L})(?:<\/?(?:span|b|strong|i|em|u|font)\b[^<>]*>)+(?=\p{Ll})/gu;

/** What an employer wrote in one of these sites' editors, as text. */
export function offerText(html: string): string {
  return stripHtml(html.replace(CUT_WORD_RE, ''));
}

const COUNTRY = 'Nouvelle-Calédonie';
/** The neighbours and "the mainland" as an ad here names them; the gazetteer knows the rest of the world. */
const ELSEWHERE = /\b(?:wallis|futuna|vanuatu|port[- ]vila|tahiti|papeete|fidji|m[ée]tropole)\b|polyn[ée]sie/i;

/**
 * Where a posting is. These sites list New Caledonia, so a town of it — or no
 * town at all — is that country, said as a hint because "La Foa" and "Koné"
 * are in no gazetteer. The towns are written as src/towns.ts spells them: one
 * site has "Noumea", "NOUMEA CEDEX" and "nouméa" for the same one. A place
 * that is plainly somewhere else ("Wallis", "Brisbane, Australie") keeps its
 * own words and gets no hint.
 */
export function placeInNewCaledonia(place: string | null | undefined): Pick<NormalizedJob, 'location' | 'locationHints'> {
  const name = tidyPlace(place ?? '');
  if (ELSEWHERE.test(name) || parseLocation(name).countries.some((code) => code !== 'NC')) return { location: name };
  const town = placesNamed(name, 'place').join(', ') || name;
  const said = town === '' ? COUNTRY : town.includes(COUNTRY) ? town : `${town}, ${COUNTRY}`;
  return { location: said, locationHints: { countries: ['NC'] } };
}

/** One space between words, and ordinary letters for a place that was shouted. */
function tidyPlace(place: string): string {
  const name = place.replace(/\s+/g, ' ').trim();
  if (name !== name.toUpperCase()) return name;
  return name.toLowerCase().replace(/(^|[^\p{L}])(\p{L})/gu, (_all, before: string, letter: string) => before + letter.toUpperCase());
}
