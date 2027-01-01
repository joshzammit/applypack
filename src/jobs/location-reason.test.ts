import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { locationMismatchReason, openThroughLine } from './location-reason';

const us = { countries: ['US'], regions: ['AMERICAS'], towns: [], onsiteCities: [], workplace: ['REMOTE' as const] };
const eu = { countries: ['PL', 'DE'], regions: ['EU'], towns: [], onsiteCities: [], workplace: ['REMOTE' as const, 'HYBRID' as const] };
const anywhere = { countries: [], regions: [], towns: [], onsiteCities: [], workplace: [] };

describe('locationMismatchReason', () => {
  it('names the arrangement the search does not accept', () => {
    assert.equal(
      locationMismatchReason({ workplace: 'HYBRID', countries: ['DE'], regions: [], location: '' }, us),
      'hybrid role; this search accepts remote',
    );
    assert.equal(
      locationMismatchReason({ workplace: 'ONSITE', countries: [], regions: [], location: '' }, eu),
      'on-site role; this search accepts remote / hybrid',
    );
  });

  it('names the places on both sides when they do not overlap', () => {
    assert.equal(
      locationMismatchReason({ workplace: 'REMOTE', countries: ['PL'], regions: [], location: '' }, us),
      'open to Poland; this search hunts in United States, Americas',
    );
    assert.equal(
      locationMismatchReason({ workplace: 'HYBRID', countries: ['IN'], regions: [], location: '' }, eu),
      'office in India; this search hunts in Poland, Germany, European Union',
    );
    assert.equal(
      locationMismatchReason({ workplace: 'REMOTE', countries: [], regions: ['EU'], location: '' }, us),
      'open to European Union; this search hunts in United States, Americas',
    );
  });

  it('says when the posting names no place at all', () => {
    assert.equal(
      locationMismatchReason({ workplace: 'REMOTE', countries: [], regions: [], location: '' }, us),
      'no country named; this search hunts in United States, Americas',
    );
  });

  it('explains what the search\'s own list cannot: the candidate does not live there (ADR 0033)', () => {
    const uaEu = { ...eu, residence: 'UA', relocation: 'no' };
    assert.equal(
      locationMismatchReason({ workplace: 'REMOTE', countries: [], regions: ['EU'], location: '' }, uaEu),
      'open to European Union; you live in Ukraine and this search does not relocate',
    );
    assert.equal(
      locationMismatchReason({ workplace: 'HYBRID', countries: ['PL'], regions: [], location: '' }, { ...uaEu, relocation: 'sponsorship' }),
      'office in Poland; you live in Ukraine',
    );
    // A search that hunts anywhere still has a residence to answer for.
    assert.equal(
      locationMismatchReason({ workplace: 'REMOTE', countries: ['US'], regions: [], location: '' }, { ...anywhere, residence: 'UA', relocation: 'no' }),
      'open to United States; you live in Ukraine and this search does not relocate',
    );
  });

  it('says nothing about residence when the posting covers it, or none is set', () => {
    const uaEu = { ...eu, residence: 'UA', relocation: 'no' };
    assert.equal(locationMismatchReason({ workplace: 'REMOTE', countries: [], regions: ['EUROPE'], location: '' }, uaEu), null);
    assert.equal(locationMismatchReason({ workplace: 'REMOTE', countries: [], regions: ['WORLDWIDE'], location: '' }, uaEu), null);
    assert.equal(locationMismatchReason({ workplace: 'REMOTE', countries: ['UA', 'PL'], regions: [], location: '' }, uaEu), null);
    assert.equal(locationMismatchReason({ workplace: 'REMOTE', countries: [], regions: ['EU'], location: '' }, eu), null);
  });

  it('has nothing to add when the columns agree or say nothing', () => {
    assert.equal(locationMismatchReason({ workplace: 'REMOTE', countries: ['US'], regions: [], location: '' }, us), null);
    assert.equal(locationMismatchReason({ workplace: 'REMOTE', countries: ['PL'], regions: [], location: '' }, eu), null);
    assert.equal(locationMismatchReason({ workplace: 'REMOTE', countries: [], regions: ['EUROPE'], location: '' }, eu), null);
    assert.equal(locationMismatchReason({ workplace: 'ONSITE', countries: ['IN'], regions: [], location: '' }, anywhere), null);
    assert.equal(locationMismatchReason({ workplace: 'UNKNOWN', countries: [], regions: [], location: '' }, anywhere), null);
  });

  it('names the town when the search keeps to others of the country (ADR 0071)', () => {
    const noumea = { ...anywhere, countries: ['NC'], towns: ['NC-dumbea', 'NC-noumea'] };
    const job = { workplace: 'UNKNOWN' as const, countries: ['NC'], regions: [], location: 'Ouaco (Kaala-Gomen), Nouvelle-Calédonie' };
    assert.equal(locationMismatchReason(job, noumea), 'office in Ouaco (Kaala-Gomen); this search hunts in Nouméa, Dumbéa');
    assert.equal(locationMismatchReason({ ...job, location: 'Dumbéa, Nouvelle-Calédonie' }, noumea), null);
    assert.equal(
      locationMismatchReason({ workplace: 'ONSITE', countries: ['FR'], regions: [], location: 'Paris' }, { ...noumea, regions: ['APAC'] }),
      'office in France; this search hunts in Nouméa, Dumbéa, Asia-Pacific',
    );
  });
});

// #605: the code overrules a model that called a Europe-remote posting closed to Poland; the page says why beside its summary.
describe('openThroughLine', () => {
  const plDe = { countries: ['PL', 'DE'], regions: [], workplace: ['REMOTE' as const], residence: null };
  const europe = { workplace: 'REMOTE' as const, regions: ['EUROPE'], source: 'parsed' };

  it('names the group and the places of the search it holds', () => {
    assert.equal(openThroughLine(europe, plDe), 'Remote across Europe, which includes Poland, Germany');
    assert.equal(openThroughLine(europe, { ...plDe, residence: 'PL' }), 'Remote across Europe, which includes Poland');
    assert.equal(openThroughLine(europe, { ...plDe, countries: [], regions: ['EU'] }), 'Remote across Europe, which includes European Union');
    assert.equal(openThroughLine(europe, { ...plDe, countries: [], regions: ['EUROPE'] }), 'Remote across Europe, where this search hunts');
  });

  it('says nothing where the place does not prove it', () => {
    assert.equal(openThroughLine({ ...europe, source: 'ai' }, plDe), null);
    assert.equal(openThroughLine({ ...europe, regions: ['WORLDWIDE'] }, plDe), null);
    assert.equal(openThroughLine({ ...europe, regions: ['LATAM'] }, plDe), null);
    assert.equal(openThroughLine({ ...europe, workplace: 'HYBRID' as const }, plDe), null);
    assert.equal(openThroughLine(europe, { ...plDe, residence: 'UA' }), null);
  });
});
