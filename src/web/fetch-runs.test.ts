import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeFetchRun, createFetchRun, fetchRunBackLabel, fetchRunSubtitle, getFetchRun, recordReading, recordSource, updateFetchRun } from './fetch-runs';

/*
 * How long "Fetch now" remembers a run (#407). The registry is one per
 * process, so every test ends with no run at work.
 */

const fields = { classify: true, backUrl: '/runs', scope: 'every', sites: [] } as const;
const MIN = 60_000;

/** A run that starts and ends at once: creating one is what prunes. */
function nextPress(): void {
  updateFetchRun(createFetchRun(fields).id, { stage: 'done', stats: {} });
}

test('a long run keeps its verdict for half an hour after it finished, not after it started', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 5_000_000 });
  const run = createFetchRun(fields);
  t.mock.timers.tick(40 * MIN);
  assert.equal(activeFetchRun()?.id, run.id);
  updateFetchRun(run.id, { stage: 'done', stats: { persisted: 12 } });

  t.mock.timers.tick(MIN);
  nextPress();
  assert.deepEqual(getFetchRun(run.id)?.stats, { persisted: 12 });

  t.mock.timers.tick(28 * MIN);
  nextPress();
  assert.equal(getFetchRun(run.id)?.stage, 'done');

  t.mock.timers.tick(2 * MIN);
  nextPress();
  assert.equal(getFetchRun(run.id), null);
});

test('a run that never returns stops holding the guard, and the next press drops it', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 9_000_000 });
  const hung = createFetchRun(fields);
  t.mock.timers.tick(5 * 60 * MIN);
  assert.equal(activeFetchRun()?.id, hung.id);

  t.mock.timers.tick(61 * MIN);
  assert.equal(activeFetchRun(), null);
  nextPress();
  assert.equal(getFetchRun(hung.id), null);
});

test('a run that failed is kept as a finished one is', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 13_000_000 });
  const run = createFetchRun(fields);
  t.mock.timers.tick(45 * MIN);
  updateFetchRun(run.id, { stage: 'error' });
  t.mock.timers.tick(10 * MIN);
  nextPress();
  assert.equal(getFetchRun(run.id)?.stage, 'error');
});

test('a Check now speaks of its one source, and a failed run goes back the way it came (#606)', () => {
  const one = { companyId: 7, name: 'Acme' };
  assert.equal(fetchRunSubtitle({ classify: true, scope: one, backUrl: '/companies', sites: [] }), 'fetch.oneSourceThenThe');
  assert.equal(fetchRunSubtitle({ classify: false, scope: { ...one, folder: true }, backUrl: '/companies/7/files', sites: [] }), 'fetch.oneSourceNewJobs');
  assert.equal(fetchRunSubtitle({ classify: true, scope: 'every', backUrl: '/runs', sites: [] }), 'fetch.everyEnabledSourceThenThe');
  assert.equal(fetchRunSubtitle({ classify: false, scope: 'every', backUrl: '/runs', sites: [] }), 'fetch.everyEnabledSourceNewJobs');
  assert.equal(fetchRunSubtitle({ classify: false, scope: 'aggregators', backUrl: '/welcome', sites: [] }), 'fetch.setupSearchSubtitle');

  assert.equal(fetchRunBackLabel('/runs'), 'fetch.backToRuns');
  assert.equal(fetchRunBackLabel('/welcome'), 'fetch.backToSetup');
  assert.equal(fetchRunBackLabel('/companies'), 'fetch.backToCompanies');
  assert.equal(fetchRunBackLabel('/companies/7/files'), 'fetch.backToFiles');
});

test('a run that asks only the sites of the searched place says so (ADR 0070)', () => {
  const sites = ['job.nc', 'annonces.nc'];
  assert.equal(fetchRunSubtitle({ classify: true, scope: 'every', backUrl: '/runs', sites }), 'fetch.localThenThe');
  assert.equal(fetchRunSubtitle({ classify: false, scope: 'every', backUrl: '/runs', sites }), 'fetch.localNewJobs');
  assert.equal(fetchRunSubtitle({ classify: false, scope: 'aggregators', backUrl: '/welcome', sites }), 'fetch.localSetup');
});

test('a run names the source it is reading until that source answers', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 17_000_000 });
  const run = createFetchRun(fields);
  recordReading(run.id, { company: 'job.nc', done: 0, total: 3 });
  assert.deepEqual([run.sourcesDone, run.sourcesTotal, run.reading], [0, 3, [{ name: 'job.nc', since: 17_000_000 }]]);
  // Two sites read side by side: the one that answers first leaves the other on the line.
  t.mock.timers.tick(5);
  recordReading(run.id, { company: 'annonces.nc', done: 0, total: 3 });
  recordSource(run.id, { company: 'annonces.nc', atsType: 'ANNONCESNC', status: 'ok', count: 30, done: 1, total: 3, durationMs: 1_000 });
  assert.deepEqual([run.sourcesDone, run.jobsFetched, run.reading], [1, 30, [{ name: 'job.nc', since: 17_000_000 }]]);
  recordSource(run.id, { company: 'job.nc', atsType: 'JOBNC', status: 'ok', count: 89, done: 2, total: 3, durationMs: 120_000 });
  assert.deepEqual([run.sourcesDone, run.jobsFetched, run.reading], [2, 119, []]);
  updateFetchRun(run.id, { stage: 'done', stats: {} });
});
