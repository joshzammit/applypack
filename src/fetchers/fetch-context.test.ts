import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_CONTEXT, searchPlaces, searchTitleWords } from './fetch-context';

describe('searchPlaces', () => {
  it('unions the places of every running search, once each', () => {
    assert.deepEqual(
      searchPlaces([
        { countries: ['PL', 'DE'], regions: ['EU'] },
        { countries: ['DE', 'US'], regions: [] },
      ]),
      { countries: ['PL', 'DE', 'US'], regions: ['EU'] },
    );
  });

  it('one search that hunts anywhere makes the context anywhere', () => {
    assert.deepEqual(searchPlaces([{ countries: ['PL'], regions: [] }, { countries: [], regions: [] }]), EMPTY_CONTEXT);
    assert.deepEqual(searchPlaces([{ countries: ['PL'], regions: ['WORLDWIDE'] }]), EMPTY_CONTEXT);
  });

  it('no searches is anywhere too', () => {
    assert.deepEqual(searchPlaces([]), EMPTY_CONTEXT);
  });
});

describe('searchTitleWords', () => {
  it('says each trade in French before the stack any search needs, once each', () => {
    assert.deepEqual(
      searchTitleWords([
        { roleTypes: ['Comptable', ' chef comptable '], stackRequired: ['Sage'] },
        { roleTypes: ['technical support', 'IT generalist', 'Assistant'], stackRequired: ['sage', '', 'C++'] },
      ]),
      ['Comptable', 'informatique', 'informaticien', 'Assistant', 'Sage', 'C++'],
    );
    assert.deepEqual(searchTitleWords([]), []);
  });
});
