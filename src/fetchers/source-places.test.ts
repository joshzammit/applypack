import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AtsType } from '@prisma/client';
import { isAggregator } from '../web/source-groups';
import { askedFor, isLocalBoard, LOCAL_BOARDS, remoteOnlyThere, runningScope, searchesWithLocalBoards, sourceScope } from './source-places';

const search = (countries: string[], regions: string[] = []) => ({ countries, regions });
const LOCAL = Object.values(AtsType).filter(isLocalBoard);

describe('sourceScope', () => {
  it('names a place with sites of its own only when a search names the place itself', () => {
    assert.deepEqual(sourceScope([search(['NC'])]), { named: ['NC'], localOnly: true });
    assert.deepEqual(sourceScope([search(['FR', 'NC'])]), { named: ['NC'], localOnly: false });
    // A group that holds New Caledonia is not a wish to work there.
    assert.deepEqual(sourceScope([search([], ['APAC'])]), { named: [], localOnly: false });
    assert.deepEqual(sourceScope([search([], ['WORLDWIDE'])]), { named: [], localOnly: false });
  });

  it('is local only when every search is', () => {
    assert.equal(sourceScope([search(['NC']), search(['NC'])]).localOnly, true);
    assert.deepEqual(sourceScope([search(['NC']), search(['FR'])]), { named: ['NC'], localOnly: false });
    // A second search that hunts anywhere wants the other listings.
    assert.deepEqual(sourceScope([search(['NC']), search([])]), { named: ['NC'], localOnly: false });
    assert.deepEqual(sourceScope([search(['NC'], ['EU'])]), { named: ['NC'], localOnly: false });
  });

  it('hands a local site the words of the searches that name its place, not of the others', () => {
    const [here, elsewhere, both] = [search(['NC']), search(['PL']), search(['FR', 'NC'])];
    assert.deepEqual(searchesWithLocalBoards([here, elsewhere, both, search([], ['WORLDWIDE'])]), [here, both]);
  });

  it('asks as it always did when no search says a place, or there is none', () => {
    assert.deepEqual(sourceScope([search([])]), { named: [], localOnly: false });
    assert.deepEqual(sourceScope([]), { named: [], localOnly: false });
  });
});

describe('runningScope', () => {
  const running = (roleTypes: string[], countries: string[]) => ({ ...search(countries), roleTypes, stackRequired: [] });

  it('leaves a blank search out: a new one next to a New Caledonia one does not open the world', () => {
    assert.deepEqual(runningScope([running(['Comptable'], ['NC']), running([], [])]), { named: ['NC'], localOnly: true });
    assert.deepEqual(runningScope([running(['Comptable'], ['FR']), running([], ['NC'])]), { named: [], localOnly: false });
  });

  it('reads the places of blank searches when there is no other', () => {
    assert.deepEqual(runningScope([running([], ['NC'])]), { named: ['NC'], localOnly: true });
    assert.deepEqual(runningScope([]), { named: [], localOnly: false });
  });
});

describe('remoteOnlyThere', () => {
  const taking = (workplace: string[], countries: string[], regions: string[] = []) => ({ ...search(countries, regions), workplace });

  it('is a New Caledonia search left at remote only, as a new one starts', () => {
    assert.equal(remoteOnlyThere(taking(['REMOTE'], ['NC'])), true);
    assert.equal(remoteOnlyThere(taking(['REMOTE', 'ONSITE'], ['NC'])), false);
    // None ticked = every arrangement is taken.
    assert.equal(remoteOnlyThere(taking([], ['NC'])), false);
  });

  it('says nothing of a search with other places to find remote work in', () => {
    assert.equal(remoteOnlyThere(taking(['REMOTE'], ['NC', 'FR'])), false);
    assert.equal(remoteOnlyThere(taking(['REMOTE'], ['NC'], ['WORLDWIDE'])), false);
    assert.equal(remoteOnlyThere(taking(['REMOTE'], [])), false);
  });
});

describe('askedFor', () => {
  it('knows the three New Caledonian sites', () => {
    assert.deepEqual(LOCAL.sort(), ['ANNONCESNC', 'JOBNC', 'PROVINCESUD']);
    assert.deepEqual(LOCAL_BOARDS.map((board) => board.place), ['NC', 'NC', 'NC']);
    for (const board of LOCAL_BOARDS) assert.match(new URL(board.careerUrl).host, /\.nc$/);
  });

  it('asks a New Caledonia search\'s own sites and no other listing', () => {
    const scope = sourceScope([search(['NC'])]);
    for (const atsType of Object.values(AtsType)) {
      if (isLocalBoard(atsType)) assert.equal(askedFor(atsType, scope), true, atsType);
      else if (isAggregator({ atsType })) assert.equal(askedFor(atsType, scope), false, atsType);
      // A board, a feed, a page or a folder the user added is theirs to read.
      else assert.equal(askedFor(atsType, scope), true, atsType);
    }
  });

  it('asks everything when New Caledonia is one place among others', () => {
    const scope = sourceScope([search(['NC', 'FR'])]);
    for (const atsType of Object.values(AtsType)) assert.equal(askedFor(atsType, scope), true, atsType);
  });

  it('never asks the New Caledonian sites for a search that does not name the place', () => {
    for (const searches of [[search([])], [search(['US'])], [search([], ['WORLDWIDE'])], []]) {
      const scope = sourceScope(searches);
      for (const atsType of Object.values(AtsType)) assert.equal(askedFor(atsType, scope), !isLocalBoard(atsType), atsType);
    }
  });
});
