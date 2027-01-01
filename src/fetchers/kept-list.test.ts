import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { NormalizedJob } from '../types';
import { clockDated } from './dates';
import { keepList, keptJob, readKeptList } from './kept-list';

const BEGAN = Date.parse('2027-01-01T04:00:00Z');
const offer: NormalizedJob = {
  companyId: 7,
  externalId: 'technicien-h-f',
  title: 'Technicien (H/F)',
  url: 'https://site.example/offres/technicien-h-f',
  location: 'Païta, Nouvelle-Calédonie',
  locationHints: { countries: ['NC'] },
  description: 'Les premiers mots…',
  postedAt: new Date('2026-12-30T00:00:00Z'),
  employer: 'Société Exemple',
};

const keep = (jobs: NormalizedJob[], notes = new Map<string, string>()): unknown =>
  JSON.parse(JSON.stringify(keepList({ query: '', readAt: new Date(BEGAN).toISOString(), next: null, jobs, notes, began: BEGAN })));
const hoursLater = (hours: number) => new Date(BEGAN + hours * 60 * 60 * 1000);

describe('the list a row keeps', () => {
  it('gives its offers back as the list said them, without the first words of their text', () => {
    const kept = readKeptList(keep([offer], new Map([['technicien-h-f', 'NOUMEA']])), '', hoursLater(1))!;
    assert.deepEqual(keptJob(kept.rows[0]!, 7), { ...offer, description: '' });
    assert.equal(kept.rows[0]!.note, 'NOUMEA');
  });

  it('does not pass off the clock of one read as the date of an offer that has none', () => {
    const kept = readKeptList(keep([{ ...offer, postedAt: new Date(BEGAN + 1) }]), '', hoursLater(1))!;
    assert.equal(kept.rows[0]!.postedAt, null);
    const began = Date.now();
    assert.ok(clockDated(keptJob(kept.rows[0]!, 7).postedAt, began));
  });

  it('is no list once it is a day old, or when it was asked with other words', () => {
    const list = keep([offer]);
    assert.ok(readKeptList(list, '', hoursLater(23)));
    assert.equal(readKeptList(list, '', hoursLater(24)), null);
    assert.equal(readKeptList(list, 'vendeur', hoursLater(1)), null);
  });

  it('is not read out of what a feed leaves in the same column', () => {
    for (const value of [null, undefined, {}, { url: 'https://feed.example', etag: '"1"', lastModified: null, count: 3, rules: null }]) {
      assert.equal(readKeptList(value, '', hoursLater(1)), null);
    }
  });
});
