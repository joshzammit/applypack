import { employerGate, hiringKey, type EmployerRules } from '../employer';
import { anyBaseFilterReason, type FilterProfile } from '../filter';
import type { TurnedAway } from '../funnel';
import { parseLocation } from '../location';
import type { NormalizedJob } from '../types';
import { alertsEveryPosting, type WatchRules } from '../watchlist/interval';
import type { StoredPlace } from './location-merge';

/*
 * The gates in front of any AI, as one question about one fetched row: the
 * searches' filter, then who hires. Pure. The tick asks it before it stores
 * anything (process-jobs.ts), and a source whose list carries no text asks it
 * before it opens a page (listed-rows.ts, ADR 0070) — one function, so a page
 * is never opened for a row whose list already says enough to turn it away.
 */

export interface GatedPosting {
  /** The structured reading of the location string (ADR 0031): the source's hints first, the parser for the rest. */
  place: StoredPlace;
  /** employer.ts:hiringKey — the aggregator's employer, else the source; null when nobody said (ADR 0056). */
  employerKey: string | null;
  /** The gate that turned it away; null = admitted. */
  turnedAway: TurnedAway | null;
}

export function gatePosting(
  item: { job: NormalizedJob; companyName: string; watch?: WatchRules },
  searches: readonly FilterProfile[],
  employers: EmployerRules,
): GatedPosting {
  const { job, companyName, watch } = item;
  const place = parseLocation(job.location, job.locationHints);
  const employerKey = hiringKey(job.employer, companyName, job.employer !== undefined);
  // A posting the user saved themselves is taken as a paste is (ADR 0062):
  // they chose it, so no search's filter and no employer rule turns it away.
  if (job.handPicked === true) return { place, employerKey, turnedAway: null };
  // A watched company set to "every posting" is the user saying they want to
  // SEE what appears there, so the roster's gate does not apply to it. The
  // posting is still classified — the policy decides what is done with the
  // verdict, not whether one is formed (ADR 0036).
  const everyPosting = alertsEveryPosting(watch);
  const rejected = everyPosting ? null : anyBaseFilterReason({ ...job, ...place }, searches);
  // Who hires, before any AI: a muted company, or one applied to inside the
  // re-apply window, is turned away like a filter reject — no row, no call.
  // Reversible: after an unmute the next tick meets the posting as new.
  return { place, employerKey, turnedAway: rejected ?? employerGate(employerKey, employers, everyPosting) };
}
