import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { offerText, placeInNewCaledonia } from './new-caledonia';

const HERE = { countries: ['NC'] };

describe('offerText', () => {
  it('joins a word whose first letter a text pasted from Word styles apart', () => {
    const pasted = '<p>pour a<span style="font-size:11pt">ssurer le suivi, </span><span>p</span><span>ar équipe ; bilan,é</span><b>tabli</b></p>';
    assert.equal(offerText(pasted), 'pour assurer le suivi, par équipe ; bilan,établi');
  });

  it('leaves two words two, one of a single letter among them', () => {
    assert.equal(offerText('<b>CDI</b><span>temps plein</span>, il y a <b>deux</b> postes'), 'CDI temps plein, il y a deux postes');
    assert.equal(offerText('Soudeur H/F<b>pour</b> un atelier, permis <b>B</b> exigé'), 'Soudeur H/F pour un atelier, permis B exigé');
  });
});

describe('placeInNewCaledonia', () => {
  it('puts a town of the territory in its country, with the hint the gazetteer cannot give', () => {
    assert.deepEqual(placeInNewCaledonia('Koné'), { location: 'Koné, Nouvelle-Calédonie', locationHints: HERE });
    assert.deepEqual(placeInNewCaledonia('  La  Foa '), { location: 'La Foa, Nouvelle-Calédonie', locationHints: HERE });
  });

  it('writes a town one way, however the ad spelled it', () => {
    for (const said of ['Noumea', 'nouméa', 'NOUMÉA', 'NOUMEA CEDEX', '98800 Nouméa cedex 2', 'Nouméa (Magenta)']) {
      assert.equal(placeInNewCaledonia(said).location, 'Nouméa, Nouvelle-Calédonie', said);
    }
    assert.equal(placeInNewCaledonia('LE MONT-DORE').location, 'Mont-Dore, Nouvelle-Calédonie');
    assert.equal(placeInNewCaledonia('PAITA / Dumbea').location, 'Païta, Dumbéa, Nouvelle-Calédonie');
    assert.equal(placeInNewCaledonia('Tontouta').location, 'Tontouta (Païta), Nouvelle-Calédonie');
  });

  it('keeps the words of a place that is no town, a shouted one in ordinary letters', () => {
    assert.equal(placeInNewCaledonia('Tout le territoire').location, 'Tout le territoire, Nouvelle-Calédonie');
    assert.equal(placeInNewCaledonia('COL DES ROUSSETTES').location, 'Col Des Roussettes, Nouvelle-Calédonie');
  });

  it('is the territory when nobody named a town, and says it once', () => {
    assert.deepEqual(placeInNewCaledonia(null), { location: 'Nouvelle-Calédonie', locationHints: HERE });
    assert.deepEqual(placeInNewCaledonia(''), { location: 'Nouvelle-Calédonie', locationHints: HERE });
    assert.equal(placeInNewCaledonia('Bourail, Nouvelle-Calédonie').location, 'Bourail, Nouvelle-Calédonie');
  });

  it('leaves a place that is plainly elsewhere its own words, and gives no hint', () => {
    for (const town of ['Wallis et Futuna', 'Port-Vila', 'Tahiti', 'Métropole', 'Brisbane, Australie', 'Paris, France']) {
      assert.deepEqual(placeInNewCaledonia(town), { location: town }, town);
    }
  });
});
