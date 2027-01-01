import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { annoncesNcAd, fetchAnnoncesNc, offersOwnWork, parseAnnoncesNcList } from './annoncesnc';
import { EMPTY_CONTEXT } from './fetch-context';
import { NOTHING_TO_STORE } from './listed-pages';

const NOW = new Date('2027-01-01T00:00:00Z');

/** The shape of the site's pages on 2027-01-01, with ads nobody posted. */
const page = (props: object) => `<!doctype html><script data-page="app" type="application/json">${JSON.stringify({ component: 'Embauche', props })}</script>`;
const ad = (id: number, title: string, over: object = {}) => ({
  id,
  title,
  slug: `annonce-${id}`,
  published_at: '2026-12-31T06:38:22.784+11:00',
  locality: { id: 41, name: 'Nouméa' },
  ...over,
});
const list = (...data: object[]) => page({ posts: { data, total: 502 } });

describe('parseAnnoncesNcList', () => {
  it('reads each ad with its town and its date, and names no employer', () => {
    assert.deepEqual(parseAnnoncesNcList(list(ad(12, 'Boulanger  (H/F)')), 7, NOW), {
      listed: 1,
      jobs: [
        {
          companyId: 7,
          externalId: '12',
          title: 'Boulanger (H/F)',
          url: 'https://annonces.nc/embauche/posts/annonce-12',
          location: 'Nouméa, Nouvelle-Calédonie',
          locationHints: { countries: ['NC'] },
          description: '',
          postedAt: new Date('2026-12-30T19:38:22.784Z'),
          employer: null,
        },
      ],
    });
  });

  it('leaves out an ad nobody took down and one that offers work, and still counts them as read', () => {
    const { listed, jobs } = parseAnnoncesNcList(
      list(ad(1, 'Serveur', { published_at: '2024-02-01T08:00:00+11:00' }), ad(2, "Recherche d'emploi"), ad(3, 'Serveuse', { locality: null })),
      7,
      NOW,
    );
    assert.equal(listed, 3);
    assert.deepEqual(jobs.map((job) => [job.externalId, job.location]), [['3', 'Nouvelle-Calédonie']]);
  });

  it('gives an ad whose date does not read the moment of the read', () => {
    const before = Date.now();
    const [job] = parseAnnoncesNcList(list(ad(1, 'Serveur', { published_at: 'hier' })), 7, NOW).jobs;
    assert.ok(job!.postedAt.getTime() >= before);
  });

  it('passes over a row whose address could lead elsewhere', () => {
    assert.equal(parseAnnoncesNcList(list(ad(1, 'Serveur', { slug: '../../compte' })), 7, NOW).listed, 0);
  });

  it('fails on a page that carries no ads at all: the site changed, it is not empty', () => {
    assert.throws(() => parseAnnoncesNcList('<h1>Maintenance</h1>', 7, NOW), /annonces\.nc: schema invalid/);
    assert.throws(() => parseAnnoncesNcList(page({ posts: null }), 7, NOW), /annonces\.nc: schema invalid/);
  });
});

describe('annoncesNcAd', () => {
  const post = (over: object) => page({ post: { title: 'Boulanger', description: 'Fournil du centre, travail de nuit.\n', fields: [], ...over } });

  it('reads the text and the facts beside it, and never who posted the ad', () => {
    const html = post({
      fields: [{ label: 'Expérience', value: '2 ans' }, { label: 'Diplôme', value: null }, { label: 'Type de contrat', value: 'CDI' }],
      userId: 991,
      contact: { name: 'Camille Exemple', phone: '00.00.00' },
    });
    assert.deepEqual(annoncesNcAd(html), { description: 'Fournil du centre, travail de nuit.\n\nExpérience : 2 ans\nType de contrat : CDI' });
  });

  it('has nothing to store when the text turns out to be somebody looking for work', () => {
    assert.equal(annoncesNcAd(post({ description: "Bonjour, je recherche un emploi de boulanger. J'ai dix ans d'expérience." })), NOTHING_TO_STORE);
  });

  it('is null for a page that is no ad', () => {
    assert.equal(annoncesNcAd('<h1>Page non trouvée</h1>'), null);
    assert.equal(annoncesNcAd(list(ad(1, 'Serveur'))), null);
  });
});

describe('offersOwnWork', () => {
  it('knows a person who looks for work, by the title or by the first lines', () => {
    for (const [title, text] of [
      ["RECHERCHE D’EMPLOI", ''],
      ["À la recherche d'un emploi", ''],
      ['Cherche travail sur Nouméa', ''],
      ['Dev web disponible', ''],
      ['Chef de partie', 'Bonjour, actuellement en poste, je recherche un nouveau poste sur Nouméa.'],
      ['Technicien informatique', "Technicien cherche emploi d'appoint le soir."],
      ['Femme de ménage', 'Je cherche à compléter mes heures.'],
      ['Assistante administrative', 'Je suis indépendante et je vous aide dans vos papiers.'],
      ['Massage', 'Je vous reçois à domicile. Mes tarifs sont sur demande.'],
    ] as const) assert.equal(offersOwnWork(title, text), true, `${title} — ${text}`);
  });

  it('keeps an employer, however the ad is worded', () => {
    for (const [title, text] of [
      ['Recherche commis de cuisine', ''],
      ['Recherche comptable CDI', ''],
      ['Recherche vendeuse disponible le samedi', ''],
      ['Poste de caissier disponible', ''],
      ['Auxiliaire de vie', 'Je recherche une auxiliaire de vie pour ma mère. Poste à pourvoir en janvier.'],
      ['Technicien alarme', 'Cherche un technicien motivé, envoyer un CV par message.'],
      ['Secrétaire', "Vous cherchez un emploi stable ? Rejoignez notre cabinet."],
      ['Agent de sécurité', "Nous recherchons un agent. Si vous êtes à la recherche d'un emploi, écrivez-nous."],
      ['Boulanger', 'Fournil du centre, travail de nuit, deux jours de repos.'],
    ] as const) assert.equal(offersOwnWork(title, text), false, `${title} — ${text}`);
  });

  it('stays quick on a text written to slow it down', () => {
    const started = performance.now();
    for (const piece of ['nouvelle', 'nouvelle ', "l'", 'active ', 'recherche un ']) offersOwnWork('Annonce', `recherche ${piece.repeat(20_000)}x`);
    assert.ok(performance.now() - started < 1_000);
  });
});

describe('fetchAnnoncesNc', () => {
  it('asks for the newest ads, then for the words the searches look for', async (t) => {
    const asked: string[] = [];
    t.mock.method(globalThis, 'fetch', async (url: string) => {
      asked.push(url.replace('https://annonces.nc', ''));
      return new Response(url.includes('/posts/') ? page({ post: { title: 'Boulanger', description: 'Travail de nuit.' } }) : list(ad(asked.length, 'Boulanger')));
    });
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: NOW });
    let done = false;
    const reading = fetchAnnoncesNc(7, { ...EMPTY_CONTEXT, now: NOW, titleWords: ['développeur web', 'C++'] }).finally(() => (done = true));
    while (!done) {
      await new Promise((resolve) => setImmediate(resolve));
      t.mock.timers.tick(1_000);
    }
    assert.deepEqual(asked, [
      '/embauche',
      '/embauche/search?query=d%C3%A9veloppeur%20web',
      '/embauche/search?query=C%2B%2B',
      '/embauche/posts/annonce-1',
      '/embauche/posts/annonce-2',
      '/embauche/posts/annonce-3',
    ]);
    assert.deepEqual((await reading).map((job) => job.description), ['Travail de nuit.', 'Travail de nuit.', 'Travail de nuit.']);
  });
});
