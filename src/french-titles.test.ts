import { test } from 'node:test';
import assert from 'node:assert/strict';
import { baseFilterReason, type FilterProfile } from './filter';
import { frenchSearchWords, frenchTitleNames, titlesAreFrench } from './french-titles';

/** Which of the titles a target role takes. */
const taken = (role: string, titles: readonly string[]) => titles.filter((title) => frenchTitleNames(title, role));

const IT = [
  'TECHNICIEN INFORMATIQUE',
  'Technicien·ne informatique (H/F)',
  'Technicien d’exploitation informatique de nuit (H/F)',
  'Technicien Support Hotline (H/F)',
  'ADMINISTRATEUR RESEAUX ET SYSTEMES - H/F',
  'Ingénieur réseaux et télécommunications',
  "RESPONSABLE DES SYSTÈMES D'INFORMATION (H/F)",
];
/** The same words doing another trade's work. */
const NOT_IT = [
  'Technicien SAV piscines',
  'Technicien de maintenance des ascenseurs',
  'TECHNICIEN SYSTÈMES ÉLECTRIQUES ET POMPAGE (H/F)',
  'Agent du réseau d’eau potable',
  'Responsable Développement Commercial et Marketing',
  'Chargé de communication et d’information',
  'Médecin généraliste',
  'Assistant(e) administratif(ve)',
];

test('roles drafted in English, and the French ones a person types, take the French titles of the trade (ADR 0072)', () => {
  for (const role of ['technical support', 'it generalist', 'technicien support informatique', 'Informaticien']) {
    assert.deepEqual(taken(role, [...IT, ...NOT_IT]), IT, role);
  }
});

test('a developer is not a technician, whichever language the role is in', () => {
  const titles = ['Développeur web (H/F)', 'DEVELOPPEUR/CONCEPTEUR CONFIRME', 'Ingénieur informatique', 'TECHNICIEN INFORMATIQUE', 'Responsable Développement Commercial'];
  for (const role of ['backend', 'full-stack', 'software engineer', 'développeuse']) assert.deepEqual(taken(role, titles), titles.slice(0, 3), role);
});

test('one word that names the trade is enough; the words every trade shares are not', () => {
  assert.ok(frenchTitleNames('Secrétaire juridique', 'secrétaire médicale'));
  assert.ok(frenchTitleNames('Chauffeur poids lourd', 'chauffeur livreur'));
  assert.ok(!frenchTitleNames('Technicien frigoriste', 'technicien informatique'));
  assert.ok(!frenchTitleNames('Serveur (H/F)', 'server administrator'));
  assert.ok(!frenchTitleNames('Chargé de mission (H/F)', 'chargé de clientèle'));
  // Nothing else in the role: it has to be there whole, its links aside.
  assert.deepEqual(taken("chef d'équipe", ["Chef d'équipe", 'Chef équipe réception', 'Chef de rang', 'Équipier polyvalent']), ["Chef d'équipe", 'Chef équipe réception']);
  assert.deepEqual(taken('chef de projet', ['CHEF DE PROJET MÉCANIQUE', 'Chargé de projets']), ['CHEF DE PROJET MÉCANIQUE']);
  assert.deepEqual(taken('assistante', ['Assistant RH', 'Agent RH']), ['Assistant RH']);
});

test('masculine, feminine, plural and the inclusive forms are one word', () => {
  const same: [string, string][] = [
    ['vendeuse', 'VENDEUR H/F'],
    ['vendeur', 'Recrute vendeuses'],
    ['infirmière', 'Infirmier(ère) de bloc'],
    ['infirmier', 'INFIRMIER.E DE SANTE'],
    ['mécanicienne', 'Mécaniciens (H/F)'],
    ['animatrice', 'Animateur/Animatrice'],
    ['aide-soignante', 'Aide-Soignant(e)'],
    ['agent administratif', 'Gestionnaire administratif(ve)'],
    ['commerciale', 'Commerciaux terrain'],
    ['employée de bureau', 'EMPLOYE(E) DE BUREAU'],
  ];
  for (const [role, title] of same) assert.ok(frenchTitleNames(title, role), `${role} / ${title}`);
  // What an inclusive form cuts off is no word of its own.
  assert.ok(!frenchTitleNames('Technicien·ne SAV', 'Infirmier·ne'));
});

test('a common trade named in English finds its French titles', () => {
  const trades: [string, string, string][] = [
    ['accountant', 'COMPTABLE CONFIRME', 'Agent de caisse'],
    ['sales assistant', 'Conseiller(ère) de vente', 'Assistant RH'],
    ['human resources', 'Gestionnaire RH confirmé', 'Gestionnaire de paie'],
    ['administrative assistant', 'Agent administratif de mairie', 'Assistant SAV'],
    ['nurse', 'Infirmier de nuit (H/F)', 'Médecin du travail'],
    ['truck driver', 'Chauffeur PL', 'Magasinier'],
    ['cook', 'COMMIS DE CUISINE', 'Serveur (H/F)'],
    ['electrician', 'ELECTROTECHNICIEN', 'Plombier'],
    ['teacher', 'Professeur remplaçant', 'Moniteur'],
    ['project manager', 'Chef de projet', 'Chef de rang'],
  ];
  for (const [role, yes, no] of trades) {
    assert.ok(frenchTitleNames(yes, role), `${role} / ${yes}`);
    assert.ok(!frenchTitleNames(no, role), `${role} / ${no}`);
  }
});

test('a French site is asked for the word that names the trade, never for the whole phrase', () => {
  const asked: [string, string[]][] = [
    ['it generalist', ['informatique', 'informaticien']],
    ['technicien support informatique', ['informatique', 'informaticien']],
    ['full-stack', ['développeur', 'programmeur']],
    ['project manager', ['chef projet', 'chargé projet']],
    ['Secrétaire médicale', ['Secrétaire']],
    ["agent d'accueil", ['accueil']],
    ['aide-soignante de nuit', ['aide-soignante']],
    ['Vendeur(euse)', ['Vendeur']],
    // No word of it names a trade: it goes out as it stands.
    ['chef d’équipe', ['chef d’équipe']],
    ['technicien', ['technicien']],
  ];
  for (const [role, words] of asked) assert.deepEqual(frenchSearchWords(role), words, role);
});

test('a role of no words takes nothing', () => {
  for (const role of ['', '  ', '2', 'H/F', 'de la', '·']) assert.deepEqual(taken(role, [...IT, '2 cuisiniers (H/F)']), [], JSON.stringify(role));
  assert.ok(!frenchTitleNames('', 'informatique'));
});

test('only titles of a place whose ads are in French are read this way', () => {
  assert.ok(titlesAreFrench(['NC']));
  assert.ok(!titlesAreFrench([]), 'nobody said where');
  assert.ok(!titlesAreFrench(['NC', 'AU']));

  const search: FilterProfile = { stackRequired: [], roleTypes: ['technical support', 'it generalist'], stackExclude: ['stage'], countries: ['NC'], regions: [], towns: [], workplace: [], onsiteCities: [] };
  const posting = (title: string, countries = ['NC']) => ({ title, location: 'Nouméa', workplace: 'UNKNOWN' as const, countries, regions: [] });
  for (const title of IT) assert.equal(baseFilterReason(posting(title), search), null, title);
  for (const title of NOT_IT) assert.equal(baseFilterReason(posting(title), search), 'title', title);
  // The other gates stand, and a word to skip is still read as the search spells it.
  assert.equal(baseFilterReason(posting('Stage technicien informatique'), search), 'excluded');
  // Elsewhere a title is held to the phrase, as it always was.
  assert.equal(baseFilterReason(posting('TECHNICIEN INFORMATIQUE', ['FR']), { ...search, countries: ['FR'] }), 'title');
  assert.equal(baseFilterReason(posting('Technical Support Engineer', ['AU']), { ...search, countries: ['AU'] }), null);
});
