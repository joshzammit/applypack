import type { Company, Profile } from '@prisma/client';
import type { NormalizedJob } from '../types';
import { watchRules } from '../watchlist/interval';
import { knownIds } from './dismissed-store';
import { loadEmployerRules } from './employer-store';
import { gatePosting } from './posting-gate';

/**
 * Which rows of a list that carries no text are worth opening (ADR 0070): the
 * ones this install has not met — stored, or dismissed and deleted since —
 * that a search admits, by the gate the tick asks before it stores a row.
 */
export async function rowsWorthOpening(
  company: Pick<Company, 'id' | 'name' | 'watched' | 'alertPolicy'>,
  rows: readonly NormalizedJob[],
  searches: readonly Profile[],
): Promise<Set<string>> {
  const [known, employers] = await Promise.all([knownIds(company.id, rows.map((job) => job.externalId)), loadEmployerRules()]);
  const watch = watchRules(company);
  return new Set(
    rows
      .filter((job) => !known.has(job.externalId) && gatePosting({ job, companyName: company.name, watch }, searches, employers).turnedAway === null)
      .map((job) => job.externalId),
  );
}
