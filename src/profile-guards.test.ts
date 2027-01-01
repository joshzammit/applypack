import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BLANK_SEARCH_FIT_CAP,
  capFitOfBlankSearch,
  isBlankProfile,
  NO_PROFILE_STACK_FLAG,
} from './profile-guards';
import type { ClaudeClassification } from './types';

const classification = (
  over: Partial<ClaudeClassification> = {},
): ClaudeClassification => ({
  fit_score: 93,
  location_match: true,
  salary_min: null,
  salary_max: null,
  tech_match: [],
  red_flags: [],
  summary: 'x',
  ...over,
});

test('isBlankProfile: true only when stack AND roles are both empty', () => {
  assert.equal(isBlankProfile({ stackRequired: [], roleTypes: [] }), true);
  assert.equal(isBlankProfile({ stackRequired: ['php'], roleTypes: [] }), false);
  assert.equal(isBlankProfile({ stackRequired: [], roleTypes: ['backend'] }), false);
  assert.equal(
    isBlankProfile({ stackRequired: ['php'], roleTypes: ['backend'] }),
    false,
  );
});

test('isBlankProfile: whitespace-only entries count as empty', () => {
  assert.equal(isBlankProfile({ stackRequired: ['', '  '], roleTypes: [' '] }), true);
});

const BLANK = { stackRequired: [], roleTypes: [] };

test('capFitOfBlankSearch: a blank search is capped at 50 and flagged', () => {
  const capped = capFitOfBlankSearch(classification(), BLANK);
  assert.equal(capped.fit_score, BLANK_SEARCH_FIT_CAP);
  assert.deepEqual(capped.red_flags, [NO_PROFILE_STACK_FLAG]);
});

test('capFitOfBlankSearch: scores at or under the cap keep their value', () => {
  const capped = capFitOfBlankSearch(classification({ fit_score: 32 }), BLANK);
  assert.equal(capped.fit_score, 32);
  assert.deepEqual(capped.red_flags, [NO_PROFILE_STACK_FLAG]);
});

test('capFitOfBlankSearch: a stack or a target role alone is no blank search (ADR 0072)', () => {
  const input = classification();
  assert.equal(capFitOfBlankSearch(input, { ...BLANK, stackRequired: ['php'] }), input);
  assert.equal(capFitOfBlankSearch(input, { ...BLANK, roleTypes: ['technical support'] }), input);
});

test('capFitOfBlankSearch: existing flags are kept, ours not duplicated', () => {
  const capped = capFitOfBlankSearch(classification({ red_flags: ['low-pay', NO_PROFILE_STACK_FLAG] }), BLANK);
  assert.deepEqual(capped.red_flags, ['low-pay', NO_PROFILE_STACK_FLAG]);
});

test('capFitOfBlankSearch: does not mutate the input', () => {
  const input = classification();
  capFitOfBlankSearch(input, BLANK);
  assert.equal(input.fit_score, 93);
  assert.deepEqual(input.red_flags, []);
});
