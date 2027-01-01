import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageCheckLine, summarizeFetchRun } from './fetch-summary';

const base = { fetched: 312, sources: 71, sourcesFailed: 0, durationMs: 40_000, persisted: 118 };

test('a run that met another fetch says it did nothing and why', () => {
  const { kind, text } = summarizeFetchRun({ skipped: 1, reason: 'overlap' });
  assert.equal(kind, 'warn');
  assert.match(text, /did nothing: another fetch is running/);
});

test('a run with no source to read says so, and does not blame the network (#557)', () => {
  const { kind, text } = summarizeFetchRun({ reason: 'no-sources', fetched: 0, sources: 0, sourcesFailed: 0, durationMs: 30 });
  assert.equal(kind, 'warn');
  assert.match(text, /^Fetch now: no source to read/);
  assert.doesNotMatch(text, /network/);
});

test('a paused-pipeline run reports unscored storage and no AI spend', () => {
  const { kind, text } = summarizeFetchRun({ ...base, classify: false });
  assert.equal(kind, 'ok');
  assert.match(text, /312 jobs from 71 sources in 40\.0s — 118 new stored unscored/);
  assert.match(text, /no AI spent/);
});

test("the setup wizard's test search leaves the scoring to its last step, and never says paused", () => {
  const { kind, text } = summarizeFetchRun({ ...base, classify: false, filterRejected: 55, rejectedWorkplace: 55 }, 'Test search', true);
  assert.equal(kind, 'ok');
  assert.match(text, /^Test search: 312 jobs from 71 sources in 40\.0s — 118 new stored\. The filter set aside 55: all in an arrangement you did not pick\. Setup scores the best of them at its last step/);
  assert.doesNotMatch(text, /paused|Score them/);
});

test('a running-pipeline run reports scored and alerted counts', () => {
  const { kind, text } = summarizeFetchRun({ ...base, classified: 100, alerted: 5, sourcesFailed: 3 });
  assert.equal(kind, 'ok');
  assert.match(text, /71 sources \(3 failed\)/);
  assert.match(text, /118 new stored, 100 scored, 5 alerted\./);
});

test('a run the filter thinned says which gates took the most, and what the rest add up to (N2, #539)', () => {
  const stats = { ...base, persisted: 0, classified: 0, filterRejected: 300, rejectedTitle: 270, rejectedPlace: 25, rejectedExcluded: 5 };
  assert.match(summarizeFetchRun(stats).text, /0 alerted\. The filter set aside 300: 270 without a title keyword, 25 outside your places and 5 more\.$/);
  assert.match(summarizeFetchRun({ ...stats, rejectedExcluded: 0, filterRejected: 295 }).text, /The filter set aside 295: 270 without a title keyword, 25 outside your places\.$/);
  // #536: what a paused run stored is scored by Score them, which scores only those — not Save & re-classify, which scores everything.
  assert.match(summarizeFetchRun({ ...stats, classify: false }).text, /paused\. The filter set aside 300: .* To score them, press “Score them” on the Overview or on Jobs\.$/);
  // A run from before the counters, or one the filter left alone, says nothing about it.
  assert.doesNotMatch(summarizeFetchRun({ ...base, filterRejected: 300 }).text, /filter/);
});

test('a run where no New Caledonian title names a target role is a warning that says what to write (ADR 0070, 0072)', () => {
  const read = (kind: string) => [{ name: 'a source', kind, status: 'ok', count: 466, ms: 80_000 }];
  const stats = { ...base, fetched: 466, sources: 1, persisted: 0, classified: 0, filterRejected: 466, rejectedTitle: 466, bySource: read('PROVINCESUD') };
  const { kind, text } = summarizeFetchRun(stats);
  assert.equal(kind, 'warn');
  assert.match(text, /466: all without a title keyword\. None of the titles names one of your target roles\. .* "Target roles" in Settings → Job search\.$/);
  // Said before the way to score, on a run that stored unscored.
  assert.match(summarizeFetchRun({ ...stats, classify: false }).text, /in Settings → Job search\. To score them/);
  // One title past the gate says the words are right, be it stored already; another place's sources have nothing to learn from it.
  assert.equal(summarizeFetchRun({ ...stats, classify: false }).kind, 'warn', 'while fetching is paused too');
  const fits = summarizeFetchRun({ ...stats, filterRejected: 465, rejectedTitle: 465, duplicate: 1 });
  assert.equal(fits.kind, 'ok');
  assert.doesNotMatch(fits.text, /French/);
  assert.doesNotMatch(summarizeFetchRun({ ...stats, fetched: 0, filterRejected: 0, rejectedTitle: 0 }).text, /French/);
  assert.doesNotMatch(summarizeFetchRun({ ...stats, bySource: read('REMOTIVE') }).text, /French/);
  assert.doesNotMatch(summarizeFetchRun({ ...stats, bySource: undefined }).text, /French/);
});

test('what scoring set aside is said with its reasons and where it is, since the list does not show it (ADR 0072)', () => {
  const stats = { ...base, persisted: 5, classified: 5, dismissed: 5, dismissedLowFit: 5 };
  assert.match(summarizeFetchRun(stats).text, /5 scored, 0 alerted\. Scoring set aside 5: all under the fit threshold\. See Jobs → Dismissed\.$/);
  const mixed = { ...stats, dismissedLowFit: 3, dismissedLocation: 2, filterRejected: 9, rejectedTitle: 9 };
  assert.match(summarizeFetchRun(mixed).text, /set aside 9: all without a title keyword\. Scoring set aside 5: 3 under the fit threshold, 2 with a location mismatch\. See/);
  assert.doesNotMatch(summarizeFetchRun({ ...stats, dismissed: 0, dismissedLowFit: 0 }).text, /Dismissed/);
});

test('says how many postings wait for their page to be opened (ADR 0070)', () => {
  const stats = { ...base, fetched: 87, persisted: 69, unopened: 18, classify: false };
  assert.match(summarizeFetchRun(stats, 'Test search', true).text, /69 new stored\. 18 more wait their turn: .* goes on\. Setup/);
  assert.match(summarizeFetchRun({ ...stats, unopened: 1 }, 'Test search', true).text, / 1 more waits its turn: /);
  assert.doesNotMatch(summarizeFetchRun({ ...stats, unopened: 0 }).text, /turn/);
});

test('zero jobs is not a warning when the sources were simply unchanged', () => {
  // 44 of 62 sources answer 304 on an ordinary second tick; "check the
  // network" would be nonsense there.
  const { kind, text } = summarizeFetchRun({ ...base, fetched: 0, persisted: 0, sources: 62, sourcesUnchanged: 44 });
  assert.equal(kind, 'ok');
  assert.match(text, /44 of 62 sources unchanged since the last tick/);
});

test('names the unchanged sources alongside the fetched ones', () => {
  const { text } = summarizeFetchRun({ ...base, sources: 62, sourcesUnchanged: 44, sourcesFailed: 2 });
  assert.match(text, /62 sources \(44 unchanged, 2 failed\)/);
});

test('zero jobs from every source points at the network', () => {
  const { kind, text } = summarizeFetchRun({ ...base, fetched: 0, persisted: 0, sourcesFailed: 71 });
  assert.equal(kind, 'warn');
  assert.match(text, /no jobs from 71 sources \(71 failed\)/);
  assert.match(text, /Quiet sources/);
});

test('aborted runs and a blank profile are named honestly', () => {
  assert.equal(summarizeFetchRun({ aborted: 1, reason: 'no-active-profile' }).kind, 'err');
  const paused = summarizeFetchRun({ aborted: 1, reason: 'paused-mid-run', fetched: 40, sources: 9, durationMs: 9_000 });
  assert.equal(paused.kind, 'warn');
  assert.match(paused.text, /paused mid-run after 9 sources/);
  const blank = summarizeFetchRun({ ...base, persisted: 0, skippedBlankProfile: 1 });
  assert.equal(blank.kind, 'warn');
  assert.match(blank.text, /every running search is empty/);
  const midRun = summarizeFetchRun({ ...base, abortedMidRun: 1, skippedByPause: 20 });
  assert.equal(midRun.kind, 'warn');
  assert.match(midRun.text, /paused mid-run/);
});

test('summarizeFetchRun opens with the label the run was started under', () => {
  const { text } = summarizeFetchRun({ fetched: 0, sources: 1, sourcesUnchanged: 1, durationMs: 400 }, 'Checked Acme');
  assert.match(text, /^Checked Acme: nothing new in /);
});

/** A Check now on a change watch: one page read, never a job (#533). */
const pageRun = (status: string, extra: Record<string, number> = {}) => ({
  fetched: 0,
  sources: 1,
  sourcesFailed: status === 'empty' || status === 'not_modified' ? 0 : 1,
  durationMs: 1_200,
  bySource: [{ name: 'Datadog', status, count: 0, ms: 1_200 }],
  ...extra,
});

test('Check now on a change watch says the page was read, not that the network failed (#533)', () => {
  for (const status of ['empty', 'not_modified']) {
    const line = pageCheckLine('Checked Datadog', pageRun(status));
    assert.equal(line?.kind, 'ok');
    assert.equal(line?.text, 'Checked Datadog: the page was read — unchanged since the last check.');
  }
  // What the shared summary said for the same run.
  assert.match(summarizeFetchRun(pageRun('empty'), 'Checked Datadog').text, /check the network/);
});

test('Check now on a change watch says what the page did', () => {
  assert.match(pageCheckLine('Checked Todoist', pageRun('empty', { pageChangesFound: 1 }))?.text ?? '', /^Checked Todoist: the page changed since the last check\. One message/);
  assert.match(pageCheckLine('Checked Todoist', pageRun('empty', { pageChangesHeld: 1 }))?.text ?? '', /changed again, less than a day after the last notice/);
  assert.match(pageCheckLine('Checked Todoist', pageRun('empty', { pagesFirstRead: 1 }))?.text ?? '', /read for the first time/);
});

test('Check now on a change watch that could not read the page says so, and leaves the rest to the shared summary', () => {
  const line = pageCheckLine('Checked Todoist', pageRun('slug_gone'));
  assert.equal(line?.kind, 'err');
  assert.match(line?.text ?? '', /^Checked Todoist: the page was not read — it is gone\./);
  assert.equal(pageCheckLine('Checked Todoist', { skipped: 1, reason: 'overlap' }), null);
});
