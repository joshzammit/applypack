import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isTownCode, pickedTowns, placesNamed, townAreas, townName, townsOfPlace } from './towns';

const names = (place: string) => townsOfPlace(place).map(townName);

describe('townAreas', () => {
  it('lists the 33 communes of New Caledonia, each once, by area', () => {
    const areas = townAreas('NC');
    assert.deepEqual(areas.map(({ id, towns }) => [id, towns.length]), [['GRAND_NOUMEA', 4], ['SOUTH', 9], ['NORTH', 17], ['ISLANDS', 3]]);
    assert.equal(new Set(areas.flatMap(({ towns }) => towns.map(({ code }) => code))).size, 33);
    assert.deepEqual(areas[0]!.towns.map(({ name }) => name), ['Nouméa', 'Dumbéa', 'Païta', 'Mont-Dore']);
  });

  it('has none for a country without a table', () => {
    assert.deepEqual(townAreas('FR'), []);
  });

  it('gives each commune a code that never moves: searches store them', () => {
    assert.deepEqual(townAreas('NC').flatMap(({ towns }) => towns.map(({ code }) => code)), [
      'NC-noumea', 'NC-dumbea', 'NC-paita', 'NC-mont-dore',
      'NC-boulouparis', 'NC-bourail', 'NC-farino', 'NC-ile-des-pins', 'NC-la-foa', 'NC-moindou', 'NC-sarramea', 'NC-thio', 'NC-yate',
      'NC-belep', 'NC-canala', 'NC-hienghene', 'NC-houailou', 'NC-kaala-gomen', 'NC-kone', 'NC-kouaoua', 'NC-koumac', 'NC-ouegoa', 'NC-poindimie',
      'NC-ponerihouen', 'NC-pouebo', 'NC-pouembout', 'NC-poum', 'NC-poya', 'NC-touho', 'NC-voh',
      'NC-lifou', 'NC-mare', 'NC-ouvea',
    ]);
    assert.equal(isTownCode('NC-noumea'), true);
    assert.equal(isTownCode('NC'), false);
    assert.equal(isTownCode('NC-paris'), false);
  });
});

describe('townsOfPlace', () => {
  it('knows a commune however it is spelled', () => {
    for (const place of ['Mont-Dore', 'MONT DORE', 'Le Mont-Dore, Nouvelle-Calédonie', 'le mont–dore']) assert.deepEqual(names(place), ['Mont-Dore'], place);
    for (const place of ['Île des Pins', "L'Île-des-Pins", 'ILE DES PINS']) assert.deepEqual(names(place), ['Île des Pins'], place);
    assert.deepEqual(names("départ d'Ouvéa"), ['Ouvéa']);
  });

  it('knows a commune by a quarter, a mine or an airport of it', () => {
    assert.deepEqual(names('Tontouta'), ['Païta']);
    assert.deepEqual(names('Nouméa (Magenta)'), ['Nouméa']);
    assert.deepEqual(names('KOPETO / OUACO'), ['Poya', 'Kaala-Gomen']);
  });

  it('reads an area as its communes', () => {
    assert.deepEqual(names('Grand Nouméa, Nouvelle-Calédonie'), ['Nouméa', 'Dumbéa', 'Païta', 'Mont-Dore']);
    assert.equal(names('Nord, Nouvelle-Calédonie').length, 17);
    assert.equal(names('Province Sud').length, 13);
    assert.deepEqual(names('Province des îles'), ['Lifou', 'Maré', 'Ouvéa']);
    assert.deepEqual(names('VKP'), ['Voh', 'Koné', 'Pouembout']);
  });

  it('takes an area with a town of it beside it for the rest of an address, and any other for one more place', () => {
    assert.deepEqual(names('Nouméa, Province Sud'), ['Nouméa']);
    assert.deepEqual(names('Province Sud, Grand Nouméa'), ['Nouméa', 'Dumbéa', 'Païta', 'Mont-Dore']);
    assert.deepEqual(names('Koné, Îles Loyauté'), ['Koné', 'Lifou', 'Maré', 'Ouvéa']);
  });

  it('is empty when the place names no town', () => {
    for (const place of ['', 'Nouvelle-Calédonie', 'Tout le territoire, Nouvelle-Calédonie', 'Wallis']) assert.deepEqual(townsOfPlace(place), [], place);
  });

  it('never finds a town inside a word, nor in a word that is one of its quarters', () => {
    assert.deepEqual(townsOfPlace('Marée, Vohemar, Nordique, Poumon'), []);
    assert.deepEqual(townsOfPlace('la conception des plans, horaires de WE'), []);
  });
});

describe('placesNamed', () => {
  it('writes each commune once, with the place the text named it by', () => {
    assert.deepEqual(placesNamed('magasins de DUMBEA et de la Tontouta, siège à Nouméa (Ducos)', 'prose'), ['Dumbéa', 'Tontouta (Païta)', 'Nouméa']);
  });

  it('leaves a direction and an employer alone in a sentence', () => {
    const text = 'La province Sud recrute pour ses sites du nord, des îles et de la brousse';
    assert.deepEqual(placesNamed(text, 'prose'), []);
    assert.deepEqual(placesNamed('Déplacements sur le Grand Nouméa', 'prose'), ['Grand Nouméa']);
    assert.deepEqual(placesNamed('Nord', 'place'), ['Province Nord']);
  });

  it('is read back the same from the place it was written into', () => {
    for (const text of ['Magenta et Tontouta', 'Dumbéa, province Nord', 'Brousse', 'VKPP']) {
      assert.deepEqual(townsOfPlace(`${placesNamed(text, 'place').join(', ')}, Nouvelle-Calédonie`), townsOfPlace(text), text);
    }
  });
});

describe('pickedTowns', () => {
  it('is the towns of a country the search still names, in the order of the list', () => {
    assert.deepEqual(pickedTowns({ countries: ['NC'], towns: ['NC-paita', 'NC-noumea'] }), ['NC-noumea', 'NC-paita']);
    assert.deepEqual(pickedTowns({ countries: ['FR'], towns: ['NC-paita'] }), []);
    assert.deepEqual(pickedTowns({ countries: ['NC'], towns: ['NC-atlantis'] }), []);
  });

  it('is none of them in another country', () => {
    const search = { countries: ['NC', 'FR'], towns: ['NC-paita'] };
    assert.deepEqual(pickedTowns(search, 'NC'), ['NC-paita']);
    assert.deepEqual(pickedTowns(search, 'FR'), []);
  });
});
