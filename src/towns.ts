import { foldWords } from './text-utils';

/*
 * The towns a search may pick inside a country, and which of them a place
 * names (ADR 0071). Pure.
 *
 * One country has a table. New Caledonia's job sites name a commune — or a
 * quarter, a mine, an airport of one — where the rest of the world's name a
 * city, and its 33 communes are few enough to be ticked in a list.
 *
 * The posting parser (location.ts) does not read it, and must not:
 * "Mont-Dore" is a town of France too, and "Yaté" without its accent is one in
 * England. A name here counts only in the words of a posting already known to
 * be in the country.
 */

const COUNTRY = 'NC';

const TOWN_AREAS = ['GRAND_NOUMEA', 'SOUTH', 'NORTH', 'ISLANDS'] as const;
/** The areas the picker groups the communes by; the South is what Grand Nouméa leaves of its province. */
export type TownAreaId = (typeof TOWN_AREAS)[number];

export interface Town {
  /** What a search stores: "NC-mont-dore". */
  code: string;
  /** The commune's own name, the same in every language. */
  name: string;
}

/**
 * Each commune with the other names an ad gives it: its quarters, its mines,
 * its airport. A name that is an ordinary word as well is left out — "La
 * Conception" is a quarter of Mont-Dore and "Wé" the chief town of Lifou, and
 * both stand in ads that have nothing to do with them.
 */
const COMMUNES: Record<TownAreaId, Record<string, readonly string[]>> = {
  GRAND_NOUMEA: {
    Nouméa: [
      'Magenta', 'Ducos', 'Nouville', 'Montravel', 'Doniambo', 'Normandie', 'Anse Vata', 'Baie des Citrons', 'Rivière Salée', 'Vallée du Tir',
      'Vallée des Colons', 'Val Plaisance', 'Motor Pool', 'Logicoop', 'PK4', 'PK6', 'PK7', 'Îlot Maître', 'Île aux Canards',
    ],
    Dumbéa: ['Koutio', 'Médipôle', 'Katiramona', 'Nakutakoin'],
    Païta: ['Tontouta', 'Tamoa', 'Ondémia'],
    'Mont-Dore': ['Boulari', 'Pont-des-Français', 'Vallon-Dore', 'Yahoué', 'Plum'],
  },
  SOUTH: {
    Boulouparis: [],
    Bourail: ['Poé'],
    Farino: [],
    'Île des Pins': ['Kunié'],
    'La Foa': [],
    Moindou: [],
    Sarraméa: [],
    Thio: [],
    Yaté: ['Goro'],
  },
  NORTH: {
    Belep: [],
    Canala: ['Nakéty'],
    Hienghène: [],
    Houaïlou: ['Poro'],
    'Kaala-Gomen': ['Gomen', 'Ouaco'],
    Koné: [],
    Kouaoua: [],
    Koumac: ['Tiébaghi', 'Thiébaghi'],
    Ouégoa: [],
    Poindimié: [],
    Ponérihouen: [],
    Pouébo: [],
    Pouembout: [],
    Poum: [],
    Poya: ['Népoui', 'Kopéto'],
    Touho: [],
    Voh: ['Vavouto'],
  },
  ISLANDS: {
    Lifou: [],
    Maré: ['Tadine'],
    Ouvéa: ['Fayaoué'],
  },
};

const GROUPS = TOWN_AREAS.map((id) => ({ id, towns: Object.keys(COMMUNES[id]).map((name): Town => ({ code: codeOf(name), name })) }));
const NAMES: ReadonlyMap<string, string> = new Map(GROUPS.flatMap(({ towns }) => towns.map(({ code, name }) => [code, name] as const)));

/** What one spelling stands for: a commune, a place in one, or an area of several. */
interface Spelling {
  /** As a posting's place is written: "Païta", "Tontouta (Païta)", "Province Nord". */
  shown: string;
  codes: readonly string[];
  /** Read in a field of places alone: in a sentence "nord" is a direction and "la province Sud" an employer. */
  inPlacesOnly?: true;
}

const SPELLINGS: ReadonlyMap<string, Spelling> = new Map([
  ...TOWN_AREAS.flatMap((id) => Object.entries(COMMUNES[id])).flatMap(([name, places]) => [
    spelling(name, { shown: name, codes: [codeOf(name)] }),
    ...places.map((place) => spelling(place, { shown: `${place} (${name})`, codes: [codeOf(name)] })),
  ]),
  ...area(['Grand Nouméa'], codesIn('GRAND_NOUMEA')),
  ...area(['VKP'], ['Voh', 'Koné', 'Pouembout'].map(codeOf)),
  ...area(['VKPP'], ['Voh', 'Koné', 'Pouembout', 'Poya'].map(codeOf)),
  ...area(['Province Sud', 'Sud'], codesIn('GRAND_NOUMEA', 'SOUTH'), true),
  ...area(['Province Nord', 'Nord'], codesIn('NORTH'), true),
  ...area(['Îles Loyauté', 'Province des Îles', 'Îles'], codesIn('ISLANDS'), true),
  ...area(['Brousse'], codesIn('SOUTH', 'NORTH'), true),
]);

/** Whole words, the longest spelling first: "grand noumea" before "noumea", "province sud" before "sud". */
const ANY_SPELLING = new RegExp(`(?<![\\p{L}\\p{N}])(?:${[...SPELLINGS.keys()].sort((a, b) => b.length - a.length).join('|')})(?![\\p{L}\\p{N}])`, 'gu');

/** The towns to pick from in a country, by area; none for a country without a table. */
export function townAreas(country: string): readonly { id: TownAreaId; towns: readonly Town[] }[] {
  return country === COUNTRY ? GROUPS : [];
}

export function isTownCode(code: string): boolean {
  return NAMES.has(code);
}

/** The commune's name; the code itself when it is none. */
export function townName(code: string): string {
  return NAMES.get(code) ?? code;
}

/**
 * The towns a search keeps to, in the table's order: the ones it picked in a
 * country it still names, or in `country` alone. None is the whole country.
 */
export function pickedTowns(search: { countries: readonly string[]; towns: readonly string[] }, country = COUNTRY): string[] {
  return country === COUNTRY && search.countries.includes(COUNTRY) ? [...NAMES.keys()].filter((code) => search.towns.includes(code)) : [];
}

/**
 * The communes a posting's place stands for. Empty when it names none ("Tout
 * le territoire", or the country alone): nobody said where.
 */
export function townsOfPlace(place: string): string[] {
  return [...new Set(read(place, 'place').flatMap(({ codes }) => codes))];
}

/** The places a text names, each commune once, as a posting's place writes them: "Dumbéa", "Tontouta (Païta)". */
export function placesNamed(text: string, kind: 'place' | 'prose'): string[] {
  return read(text, kind).map(({ shown }) => shown);
}

/**
 * The spellings met, in the text's order. An area with a narrower name beside
 * it is the rest of an address ("Nouméa, Province Sud") and says nothing.
 */
function read(text: string, kind: 'place' | 'prose'): Spelling[] {
  const met = [...foldWords(text).matchAll(ANY_SPELLING)].map((m) => SPELLINGS.get(m[0])!).filter((s) => kind === 'place' || !s.inPlacesOnly);
  const narrower = (a: Spelling, b: Spelling) => a.codes.length < b.codes.length && a.codes.every((code) => b.codes.includes(code));
  const said = new Set<string>();
  return met.filter((s) => {
    if (met.some((other) => narrower(other, s)) || s.codes.every((code) => said.has(code))) return false;
    for (const code of s.codes) said.add(code);
    return true;
  });
}

function codeOf(name: string): string {
  return `${COUNTRY}-${foldWords(name).replaceAll(' ', '-')}`;
}

function codesIn(...ids: TownAreaId[]): string[] {
  return ids.flatMap((id) => Object.keys(COMMUNES[id]).map(codeOf));
}

function spelling(name: string, stands: Spelling): [string, Spelling] {
  return [foldWords(name), stands];
}

function area(names: readonly string[], codes: readonly string[], inPlacesOnly?: true): [string, Spelling][] {
  return names.map((name) => spelling(name, { shown: names[0]!, codes, ...(inPlacesOnly && { inPlacesOnly }) }));
}
