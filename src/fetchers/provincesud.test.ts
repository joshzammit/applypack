import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { EMPTY_CONTEXT } from './fetch-context';
import { forgetListing, wasListedInFull } from './listing';
import { fetchProvinceSud, parseProvinceSudList, provinceSudOffer } from './provincesud';

/** The shape of the search's answer on 2027-01-01, with offers nobody posted. */
const article = (id: string, title: string, text = 'Vous conduisez…') => `
<article class="categorie-offre-emploi"><a href="/boostweb/boost/offre/OffreArticle/${id}"><div class="cartouche-description">
<time>le 30/12/2026</time><h4>Offre d&#39;emploi</h4><h2>${title} (${id})</h2><p><font size="3">${text}</p></div></a></article>`;
const list = (articles: string, total: number | null) =>
  `<div class="results">${articles}</div>${total === null ? '' : `<div class="count-result-total"> <span class="result-menu-title"> ${total} résultats </span></div>`}`;

describe('parseProvinceSudList', () => {
  it('reads each offer with its day in Nouméa, and the total the site states', () => {
    const { jobs, rows, total } = parseProvinceSudList(list(article('OF-2026-12-1', '1 chauffeur&nbsp;PL  (H/F)') + article('OF-2026-12-2', ''), 392), 7);
    assert.equal(total, 392);
    // The second has no title: a row, not a posting.
    assert.equal(rows, 2);
    assert.deepEqual(jobs, [
      {
        companyId: 7,
        externalId: 'OF-2026-12-1',
        title: '1 chauffeur PL (H/F)',
        url: 'https://www.province-sud.nc/boostweb/boost/offre/OffreArticle/OF-2026-12-1',
        location: 'Nouvelle-Calédonie',
        locationHints: { countries: ['NC'] },
        description: 'Vous conduisez…',
        postedAt: new Date('2026-12-29T13:00:00Z'),
        employer: null,
      },
    ]);
  });

  it('states no total when the page does not', () => {
    assert.equal(parseProvinceSudList(list(article('OF-2026-12-1', 'Chauffeur'), null), 7).total, null);
  });
});

const panel = (name: string, heading: string, body: string) => `
<div class="panel panel-default panel-boost-${name}"><div class="panel-heading" role="tab"><h4 class="panel-title"><a href="#item-${name}">${heading}<span class="fa"></span></a></h4></div>
<div id="item-${name}" class="panel-collapse"><div class="panel-body">${body}</div></div></div>`;
const NUMERO = panel('numero', 'Numéro', 'OF-2026-12-1');
const resume = (end: string) => panel('resume', 'Résumé', `<p>Conduire un camion de 19 tonnes.</p><p>CDD de 3 mois${end}</p>`);
const RESUME = resume(' ; Nouméa');
const TRAITS = panel('caracteristiques', 'Caractéristique', '<ul><li>Temps complet</li></ul>');

describe('provinceSudOffer', () => {
  it('reads the panels with their headings, without the number and with no employer when the page gives none', () => {
    assert.deepEqual(provinceSudOffer(NUMERO + RESUME + TRAITS), {
      description: 'Résumé\nConduire un camion de 19 tonnes.\nCDD de 3 mois ; Nouméa\n\nCaractéristique\n• Temps complet',
      employer: null,
      location: 'Nouméa, Nouvelle-Calédonie',
      locationHints: { countries: ['NC'] },
    });
  });

  it('reads the place the office ends a summary with, in each way it writes one', () => {
    const ends = {
      ' - DUMBEA (Koutio)': 'Dumbéa, ',
      '; lieu de travail : La FOA / Boulouparis': 'La Foa, Boulouparis, ',
      ' à temps partiel - PAITA, MONT-DORE et DUMBEA (antennes décentralisées).': 'Païta, Mont-Dore, Dumbéa, ',
      ' - TONTOUTA (astreintes et déplacements ponctuels)': 'Tontouta (Païta), ',
      ' ; Province Nord': 'Province Nord, ',
      '. Anglais courant.': '',
    };
    for (const [end, place] of Object.entries(ends)) {
      assert.equal(provinceSudOffer(resume(end))!.location, `${place}Nouvelle-Calédonie`, end);
    }
  });

  it('takes the employer from the page, and its town when the summary names no place', () => {
    const employer = panel('employeur', 'Employeur', '\n  Transports du Lagon &amp; Fils\n  BOURAIL\n');
    const offer = provinceSudOffer(employer + resume(''))!;
    assert.equal(offer.employer, 'Transports du Lagon & Fils');
    assert.equal(offer.location, 'Bourail, Nouvelle-Calédonie');
    assert.doesNotMatch(offer.description, /Transports/);
    assert.equal(provinceSudOffer(employer + RESUME)!.location, 'Nouméa, Nouvelle-Calédonie');
  });

  it('keeps the name alone when the panel holds more than a name and a town', () => {
    const offer = provinceSudOffer(panel('employeur', 'Employeur', 'Transports du Lagon<br>12 rue des Pins<br>Nouméa') + resume(''))!;
    assert.equal(offer.employer, 'Transports du Lagon');
    assert.equal(offer.location, 'Nouvelle-Calédonie');
  });

  it('is null for the empty frame a failed sign-in hop answers with, and for a panel nobody filled in', () => {
    assert.equal(provinceSudOffer('<html><body><div id="content"></div></body></html>'), null);
    assert.equal(provinceSudOffer(NUMERO + panel('resume', 'Résumé', '') + TRAITS), null);
  });
});

describe('fetchProvinceSud', () => {
  /** The whole read on a clock of the test's own: the site's pace is a second a request. */
  async function read(t: { mock: typeof import('node:test').mock }, total: number) {
    const asked: string[] = [];
    t.mock.method(globalThis, 'fetch', async (url: string) => {
      const page = new URL(url).searchParams.get('page');
      asked.push(page === null ? url.split('/').pop()! : `page ${page}`);
      const ids = Array.from({ length: page === '0' ? 50 : 1 }, (_, i) => `OF-2026-1${page}-${i}`);
      return new Response(page === null ? RESUME : list(ids.map((id) => article(id, `Chauffeur ${id}`)).join(''), total));
    });
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    forgetListing(7);
    let done = false;
    const reading = fetchProvinceSud(7, { ...EMPTY_CONTEXT, worthOpening: async (rows) => new Set(rows.slice(0, 1).map((job) => job.externalId)) }).finally(() => (done = true));
    while (!done) {
      await new Promise((resolve) => setImmediate(resolve));
      t.mock.timers.tick(1_000);
    }
    return { jobs: await reading, asked };
  }

  it('reads the list to its end, and proves it whole when the site\'s total agrees', async (t) => {
    const { jobs, asked } = await read(t, 51);
    assert.equal(jobs.length, 51);
    assert.deepEqual(asked, ['page 0', 'page 1', 'OF-2026-10-0', 'OF-2026-11-0']);
    assert.equal(jobs.filter((job) => !job.unread).length, 2);
    assert.equal(wasListedInFull(7), true);
  });

  it('claims nothing about what is gone when the total says it missed some', async (t) => {
    await read(t, 60);
    assert.equal(wasListedInFull(7), false);
  });
});
