import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { EmployerRules } from '../employer';
import type { FilterProfile } from '../filter';
import type { NormalizedJob } from '../types';
import { gatePosting } from './posting-gate';

const SEARCH: FilterProfile = {
  stackRequired: [],
  roleTypes: ['comptable'],
  stackExclude: ['stage'],
  countries: ['NC'],
  regions: [],
  towns: [],
  workplace: [],
  onsiteCities: [],
};
const NOBODY: EmployerRules = { muted: new Set(), appliedUntil: new Map() };
const posting = (over: Partial<NormalizedJob> = {}): NormalizedJob => ({
  companyId: 1,
  externalId: 'a',
  title: 'Comptable (H/F)',
  url: 'https://site.example/a',
  location: 'La Foa, Nouvelle-Calédonie',
  locationHints: { countries: ['NC'] },
  description: '',
  postedAt: new Date('2027-01-01T00:00:00Z'),
  employer: 'Cabinet des Pins SARL',
  ...over,
});
const gate = (over: Partial<NormalizedJob> = {}, employers = NOBODY, watch?: Parameters<typeof gatePosting>[0]['watch']) =>
  gatePosting({ job: posting(over), companyName: 'job.nc', watch }, [SEARCH], employers);

describe('gatePosting', () => {
  it('admits a posting a search wants, with its place and who hires', () => {
    const { place, employerKey, turnedAway } = gate();
    assert.equal(turnedAway, null);
    assert.deepEqual(place.countries, ['NC']);
    assert.equal(employerKey, 'cabinet des pins');
  });

  it('names the filter that turned a posting away', () => {
    assert.equal(gate({ title: 'Soudeur' }).turnedAway, 'title');
    assert.equal(gate({ title: 'Stage comptable' }).turnedAway, 'excluded');
    assert.equal(gate({ location: 'Remote - US', locationHints: undefined }).turnedAway, 'place');
  });

  it('turns away a muted company and one applied to lately, after the filter', () => {
    const muted: EmployerRules = { muted: new Set(['cabinet des pins']), appliedUntil: new Map() };
    assert.equal(gate({}, muted).turnedAway, 'muted');
    assert.equal(gate({ title: 'Soudeur' }, muted).turnedAway, 'title');
    assert.equal(gate({}, { muted: new Set(), appliedUntil: new Map([['cabinet des pins', new Date()]]) }).turnedAway, 'applied');
    // Nobody said who hires: there is nothing to mute.
    assert.equal(gate({ employer: null }, muted).turnedAway, null);
  });

  it('lets through what the user chose: a saved posting, and a watched company on every posting', () => {
    const muted: EmployerRules = { muted: new Set(['cabinet des pins']), appliedUntil: new Map() };
    assert.equal(gate({ title: 'Soudeur', handPicked: true }, muted).turnedAway, null);
    assert.equal(gate({ title: 'Soudeur' }, NOBODY, { watched: true, alertPolicy: 'all' }).turnedAway, null);
    // A mute is the later word, even about a watched company.
    assert.equal(gate({ title: 'Soudeur' }, muted, { watched: true, alertPolicy: 'all' }).turnedAway, 'muted');
  });
});
