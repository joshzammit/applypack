import { z } from 'zod';
import type { NormalizedJob } from '../types';
import { clockDated } from './dates';

/*
 * The list of a site read page by page, as its last read left it (ADR 0070).
 * Pure. job.nc asks for ten seconds between two pages and its list has nine:
 * read whole at every "Fetch now", it took a minute and a half to meet the
 * two or three offers put up since. Kept on the source's row, where a feed's
 * last read leaves its validator (`Company.validator`), it lets that read ask
 * only for the pages above the first posting it knows.
 *
 * It holds what the list says of a posting, never the posting's text, and its
 * rows are judged again on every read: a search changed since finds in them
 * what it wants now.
 */

/** A list older than this is read whole again: what was taken down since would be opened for nothing. */
const KEPT_MS = 24 * 60 * 60 * 1000;

const keptListSchema = z.object({
  /** What the list was asked with, on a site asked by keyword. */
  query: z.string(),
  /** When the site was last asked for its list from the top down. */
  readAt: z.string().datetime(),
  /** The page to go on from, when that read stopped before the end. */
  next: z.number().int().positive().nullable(),
  rows: z.array(
    z.object({
      id: z.string().min(1),
      title: z.string(),
      url: z.string(),
      location: z.string(),
      countries: z.array(z.string()).optional(),
      employer: z.string().nullish(),
      /** Null when the site gave none. */
      postedAt: z.string().datetime().nullable(),
      /** What the list says beyond the row (`ListedSite.notes`). */
      note: z.string().optional(),
    }),
  ),
});

export type KeptList = z.infer<typeof keptListSchema>;

/** What a read met, for the next one. `began` is when it began: a date written since is the clock's, and not kept. */
export function keepList(read: {
  query: string;
  readAt: string;
  next: number | null;
  jobs: Iterable<NormalizedJob>;
  notes: ReadonlyMap<string, string>;
  began: number;
}): KeptList {
  const rows = [...read.jobs].map((job) => ({
    id: job.externalId,
    title: job.title,
    url: job.url,
    location: job.location,
    countries: job.locationHints?.countries,
    employer: job.employer,
    postedAt: clockDated(job.postedAt, read.began) ? null : job.postedAt.toISOString(),
    note: read.notes.get(job.externalId),
  }));
  return { query: read.query, readAt: read.readAt, next: read.next, rows };
}

/** The list a row kept; null when it kept none, when it was asked with other words, or when it is a day old. */
export function readKeptList(value: unknown, query: string, now: Date): KeptList | null {
  const kept = keptListSchema.safeParse(value);
  if (!kept.success || kept.data.query !== query) return null;
  return now.getTime() - Date.parse(kept.data.readAt) < KEPT_MS ? kept.data : null;
}

/** A kept row as the list would say it, without the first words it draws under a title. */
export function keptJob(row: KeptList['rows'][number], companyId: number): NormalizedJob {
  return {
    companyId,
    externalId: row.id,
    title: row.title,
    url: row.url,
    location: row.location,
    ...(row.countries && { locationHints: { countries: row.countries } }),
    description: '',
    postedAt: row.postedAt === null ? new Date() : new Date(row.postedAt),
    employer: row.employer,
  };
}
