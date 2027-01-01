import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { jobNcOffer, parseJobNcList } from './jobnc';

/** The shape of a page of the list on 2027-01-01, with offers nobody posted. */
const row = (o: { slug: string; title: string; employer: string; town: string; date: string; text: string }) => `
<tr class="odd"><td class="views-field views-field-field-logo"><img src="logo.png" alt="" /></td>
<td class="views-field views-field-title views-align-left"><strong><a href="/offres/${o.slug}">${o.title}</a></strong><br><p>${o.text}</td>
<td class="views-field views-field-field-nom-entreprise"><strong>Posté par : </strong>${o.employer}<br><strong>Lieu : </strong>${o.town}<br>
<strong>Date : </strong><span class="date-display-single" property="dc:date" datatype="xsd:dateTime" content="${o.date}">31/12/2026</span><br></td>
<td class="views-field views-field-view-node"><a href="/offres/${o.slug}">Voir l'offre</a></td></tr>`;

const SOUDEUR = row({ slug: 'soudeur-hf-3', title: 'Soudeur&nbsp;(H/F)', employer: 'Atelier des Niaoulis', town: 'PAITA', date: '2026-12-31T10:00:00+11:00', text: 'Vous soudez des <b>citernes</b>…' });
const COMPTABLE = row({ slug: 'comptable-47', title: 'Comptable', employer: '', town: 'Nouméa', date: '2026-12-30T08:30:00+11:00', text: 'Tenue des comptes' });
const list = (rows: string, next = false) => `<table><thead><tr><th>Offre</th></tr></thead><tbody>${rows}</tbody></table>
<ul class="pager">${next ? '<li class="pager-next"><a title="Aller à la page suivante" href="/offres?page=1">suivant ›</a></li>' : ''}</ul>`;

describe('parseJobNcList', () => {
  it('reads each offer with its employer and its day, and keeps the employer\'s town apart', () => {
    const addresses = new Map<string, string>();
    const { jobs, more } = parseJobNcList(list(SOUDEUR + COMPTABLE, true), 7, addresses);
    assert.equal(more, true);
    assert.deepEqual([...addresses], [['soudeur-hf-3', 'PAITA'], ['comptable-47', 'Nouméa']]);
    assert.deepEqual(jobs[0], {
      companyId: 7,
      externalId: 'soudeur-hf-3',
      title: 'Soudeur (H/F)',
      url: 'https://www.job.nc/offres/soudeur-hf-3',
      location: 'Nouvelle-Calédonie',
      locationHints: { countries: ['NC'] },
      description: 'Vous soudez des citernes…',
      postedAt: new Date('2026-12-30T23:00:00Z'),
      employer: 'Atelier des Niaoulis',
    });
    // An offer nobody signed names nobody; the site is never its employer (ADR 0056).
    assert.equal(jobs[1]!.employer, null);
  });

  it('knows where the job is before its page is read when the title says so', () => {
    const { jobs } = parseJobNcList(list(row({ slug: 'caissier', title: 'Caissier H/F - LA FOA/Boulouparis', employer: '', town: 'Noumea', date: '', text: '' })), 7, new Map());
    assert.equal(jobs[0]!.location, 'La Foa, Boulouparis, Nouvelle-Calédonie');
  });

  it('stops at the page with no next one, and passes over a row that is no offer', () => {
    const { jobs, more } = parseJobNcList(list(`<tr><td class="views-field views-field-title">Publicité</td></tr>${COMPTABLE}`), 7, new Map());
    assert.deepEqual(jobs.map((job) => job.externalId), ['comptable-47']);
    assert.equal(more, false);
  });
});

const LOCALISATION = '<div class="views-field views-field-field-mobilite grid-offer"><strong class="views-label">Localisation :</strong> KONE</div>';
const OFFER = `
${LOCALISATION}
<div class="views-field views-field-field-type-de-contrat-recherche grid-offer"><strong class="views-label">Type de contrat :</strong>CDI</div>
<div id="page"><div id="main-wrapper">
<div class="field field-name-field-votre-mission field-type-text-long"><div class="field-label">Votre mission&nbsp;:&nbsp;</div><ul><li>Souder des citernes</li><li>Tenir l'atelier</li></ul></div>
<div class="field field-name-field-votre-profil field-type-text-long"><div class="field-label">Votre profil&nbsp;:&nbsp;</div><p>Permis B</p></div>
<div class="field field-name-liens-offre"><a href="/user/login">Connectez-vous pour postuler</a></div>
</div></div><!-- /.section, /#content --><div class="field field-name-field-votre-mission">Une autre offre</div>`;

describe('jobNcOffer', () => {
  it('reads the offer with the labels of its page, and the place it names rather than the employer\'s address', () => {
    assert.deepEqual(jobNcOffer(OFFER, 'Soudeur', 'Paita'), {
      description: 'Type de contrat : CDI\nLocalisation : KONE\n\nVotre mission :\n\n• Souder des citernes\n• Tenir l\'atelier\n\nVotre profil :\n\nPermis B',
      location: 'Koné, Nouvelle-Calédonie',
      locationHints: { countries: ['NC'] },
    });
  });

  it('believes a title that names the town before the page\'s own field', () => {
    assert.equal(jobNcOffer(OFFER, 'Soudeur (H/F) - Ouaco', 'Paita')!.location, 'Ouaco (Kaala-Gomen), Nouvelle-Calédonie');
  });

  it('puts an offer that states no place in the towns its text names and at the employer\'s address', () => {
    const silent = OFFER.replace(LOCALISATION, '');
    assert.equal(jobNcOffer(silent, 'Soudeur', 'NOUMEA')!.location, 'Nouméa, Nouvelle-Calédonie');
    assert.equal(jobNcOffer(silent.replace('Permis B', 'Permis B, atelier de Bourail'), 'Soudeur', 'NOUMEA')!.location, 'Bourail, Nouméa, Nouvelle-Calédonie');
    assert.equal(jobNcOffer(silent, 'Soudeur', undefined)!.location, 'Nouvelle-Calédonie');
  });

  it('says the whole territory for an offer that says it, whatever the address', () => {
    assert.equal(jobNcOffer(OFFER.replace('KONE', 'Tout le territoire'), 'Soudeur', 'Noumea')!.location, 'Tout le territoire, Nouvelle-Calédonie');
  });

  it('is null for a page that is no offer', () => {
    assert.equal(jobNcOffer(list(SOUDEUR), 'Soudeur', 'PAITA'), null);
    assert.equal(jobNcOffer('<h1>Page non trouvée</h1>', 'Soudeur', undefined), null);
  });
});
