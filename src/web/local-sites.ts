import { prisma } from '../db';
import { askedFor, isLocalBoard, type SourceScope } from '../fetchers/source-places';
import { placeName } from '../i18n/places';
import { getSettings, pausedFamilies } from '../settings';

/** A search that looks only in a place with job sites of its own (ADR 0070): the place, and the sites that are read for it. */
export interface LocalSearch {
  places: string[];
  /** Empty when the user switched every one of them off: then no listing is read at all. */
  sites: string[];
}

/** What the pages say about which listings are read; null when the rest of the world is asked too. */
export async function localSearch(scope: SourceScope): Promise<LocalSearch | null> {
  if (!scope.localOnly) return null;
  const paused = pausedFamilies(await getSettings());
  const rows = await prisma.company.findMany({ where: { active: true }, select: { name: true, atsType: true }, orderBy: { id: 'asc' } });
  return {
    places: scope.named.map(placeName),
    sites: rows.filter((r) => isLocalBoard(r.atsType) && askedFor(r.atsType, scope) && !paused.includes(r.atsType)).map((r) => r.name),
  };
}
