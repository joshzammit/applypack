import { foldWords } from './text-utils';

/*
 * A search's target role against a job title written in French (ADR 0072).
 *
 * `filter.ts:titleHasKeyword` looks for a role as the phrase the search spells,
 * which holds where the two are written alike: "backend" in "Senior Backend
 * Engineer". On New Caledonia's sites (ADR 0070) it can turn away every posting,
 * run after run: the titles are French, and a resume scan drafts the roles in
 * English, so "technical support" meets "TECHNICIEN INFORMATIQUE" and shares no
 * word with it. A role in French fares no better as a phrase: "technicien
 * support informatique" stands in no title of the 272 measured there.
 *
 * So a role is read by its words. One that names the trade is enough; the ones
 * every trade shares ("technicien", "chargé") are not, and a role made of
 * nothing else has to be there whole. TRADES adds what French titles call a
 * trade the role names in English, or by another of its names.
 *
 * The gate stays the cheap one, and it errs on the side of yes: a posting
 * let through by mistake costs one reading by the classifier, which has the
 * whole text; one turned away is never seen.
 */

/** The places whose job ads are in French. Only New Caledonia's titles were measured. */
const FRENCH_ADS: readonly string[] = ['NC'];

/** Whether a posting's title is in French, by where the job is. */
export function titlesAreFrench(countries: readonly string[]): boolean {
  return countries.length > 0 && countries.every((code) => FRENCH_ADS.includes(code));
}

/** Plural and feminine endings, in the order they come off: "réseaux" is "réseau", "techniciennes" and "vendeuse" are "technicien" and "vendeur". */
const ENDINGS: readonly (readonly [RegExp, string])[] = [
  [/eaux$/, 'eau'],
  [/aux$/, 'al'],
  [/s$/, ''],
  [/trice$/, 'teur'],
  [/euse$/, 'eur'],
  [/ienne$/, 'ien'],
  [/ere$/, 'er'],
  [/ive$/, 'if'],
  [/elle$/, 'el'],
  [/e+$/, ''],
];

function rootOf(word: string): string {
  return ENDINGS.reduce((root, [ending, kept]) => root.replace(ending, kept), word);
}

/** The roots of a text's words, each once. A number or a single letter ("2 cuisiniers", "H/F", "d'") is no word. */
function rootsOf(text: string): Set<string> {
  return new Set(
    foldWords(text)
      .split(' ')
      .filter((word) => word.length > 1 && /\p{L}/u.test(word))
      .map(rootOf),
  );
}

/** What links words, and the feminine an inclusive title cuts off: "Technicien·ne", "Assistant(e)", "Conseiller.ère", "animateur(trice)". */
const LINKS = rootsOf(`
  au aux avec chez dans de des du en et la le les ou par pour sans sous sur un une and for in of or the to with
  ne se te ve fe ere iere rice trice euse enne ienne hf fh
`);

/** Words of a title that every trade shares: ranks, contracts, and the nouns a trade is added to. */
const SHARED = rootsOf(`
  adjoint affaire agence agent aide apprenti apprentissage alternance alternant assistant bureau cadre cdd cdi charge
  chef collaborateur confirme conseiller consultant coordinateur coordonnateur debutant delegue directeur emploi employe
  equipe equipier experimente expert exploitation generaliste gerant gestionnaire ingenieur interimaire manager mission
  niveau offre operateur ouvrier plein polyvalent poste prepose principal professionnel projet qualifie recherche recrute
  referent responsable secteur senior service site specialiste stage stagiaire superviseur technicien technique temps zone
  associate clerk coordinator engineer engineering entry field general generalist head junior lead level management
  manager officer operator professional project representative specialist staff supervisor technical technician worker
`);

/**
 * What a role says, English first, and what French titles call that trade.
 * Each name is matched by its words in any order: "systèmes réseaux" is in
 * "Administrateur réseaux et systèmes". The IT rows were measured on the three
 * sites' titles; the others are the trades those sites list, by their plain names.
 */
const TRADES: readonly (readonly [says: string, titles: string])[] = [
  [
    `it, computer, technical support, tech support, user support, desktop support, help desk, helpdesk, service desk,
     network, system administrator, system administration, server administrator, sysadmin, infrastructure, cybersecurity, devops, cloud,
     informatique, informaticien, support technique, support utilisateurs, hotline, systèmes réseaux, système information`,
    `informatique, informaticien, support, hotline, helpdesk, help desk, systèmes réseaux, système information,
     administrateur système, administrateur réseau, ingénieur système, ingénieur réseau, technicien réseau,
     réseau télécom, réseau télécommunication, cybersécurité, bureautique, numérique, devops, cloud, si, dsi`,
  ],
  [
    'developer, development, software, programmer, full stack, fullstack, frontend, front end, backend, back end, web, développeur, programmeur',
    'développeur, programmeur, logiciel, web, webmaster, ingénieur informatique, analyste informatique, concepteur informatique',
  ],
  ['data, statistician', 'data, données, statisticien, décisionnel'],
  ['designer, graphic design', 'graphiste, infographiste, designer, webdesigner, maquettiste'],
  ['project manager, project management, product manager, product owner', 'chef projet, chargé projet, responsable projet, conducteur travaux'],
  ['administrative, office, secretary, executive assistant', 'administratif, secrétaire, assistant direction, bureautique'],
  ['accountant, accounting, bookkeeper, bookkeeping', 'comptable, comptabilité'],
  ['finance, financial, auditor, controller', 'financier, finance, contrôleur gestion, auditeur, trésorier'],
  ['payroll', 'paie'],
  ['human resources, hr, recruiter, talent, ressources humaines', 'rh, ressources humaines, recruteur, chargé recrutement'],
  ['sales, salesperson, retail, account manager, business developer, business development', 'vendeur, vente, commercial, clientèle'],
  ['customer, client', 'client, clientèle, téléconseiller, accueil'],
  ['store manager, shop manager', 'responsable magasin, directeur magasin, gérant magasin, directeur supermarché'],
  ['cashier', 'caissier, caisse'],
  ['marketing, events, communications', 'marketing, communication, événementiel'],
  ['receptionist, front desk', 'réceptionniste, réception, accueil'],
  ['nurse, nursing', 'infirmier, ide'],
  ['caregiver, nursing assistant, care assistant', 'soignant, auxiliaire vie, avs'],
  ['doctor, physician', 'médecin'],
  ['pharmacist, pharmacy', 'pharmacien, pharmacie'],
  ['psychologist', 'psychologue'],
  ['teacher, teaching, tutor', 'enseignant, professeur, instituteur'],
  ['trainer, instructor', 'formateur, moniteur'],
  ['educator, social worker, youth worker', 'éducateur, animateur, assistant social, travailleur social'],
  ['childcare, nanny, babysitter', 'nounou, puéricultrice, garde enfants, crèche'],
  ['driver, delivery', 'chauffeur, conducteur, livreur'],
  ['warehouse, storekeeper', 'magasinier, manutentionnaire, cariste, entrepôt, préparateur commandes'],
  ['logistics, supply chain', 'logistique, approvisionneur, transit'],
  ['procurement, purchasing, buyer', 'achats, acheteur, approvisionneur'],
  ['cook, kitchen, culinary', 'cuisinier, cuisine, chef partie, traiteur'],
  ['baker, pastry', 'boulanger, pâtissier, viennoisier'],
  ['butcher', 'boucher'],
  ['waiter, waitress, bartender, barista', 'serveur, salle, chef rang, barman, barmaid, bar'],
  ['hotel, hospitality', 'hôtel, hôtellerie, restauration'],
  ['cleaner, cleaning, housekeeping, housekeeper, nettoyage, ménage', 'nettoyage, ménage, entretien, technicien surface, femme chambre'],
  ['electrician, electrical', 'électricien, électrotechnicien, électricité, électrique'],
  ['mechanic, mechanical', 'mécanicien, mécanique, électromécanicien'],
  ['refrigeration, hvac', 'frigoriste, froid, climatisation'],
  ['plumber, plumbing', 'plombier, plomberie'],
  ['carpenter, carpentry, joiner', 'charpentier, menuisier'],
  ['mason, bricklayer', 'maçon, maçonnerie'],
  ['painter', 'peintre'],
  ['welder, welding', 'soudeur, chaudronnier'],
  ['construction, civil engineer, civil engineering', 'chantier, travaux, btp, bâtiment, génie civil'],
  ['gardener, landscaping', 'jardinier, paysagiste, espaces verts'],
  ['mining, miner', 'minier, mine'],
  ['safety, hse, ehs, qhse, quality', 'qhse, hse, hygiène, sécurité, qualité, prévention'],
  ['security guard, security officer, security agent', 'agent sécurité, agent sûreté, gardien, surveillance'],
  ['environment, environmental', 'environnement'],
  ['laboratory, lab, chemist', 'laboratoire, laborantin, chimiste'],
  ['hairdresser', 'coiffeur'],
  ['beautician', 'esthéticien, spa'],
  ['legal, lawyer, paralegal', 'juridique, juriste, avocat'],
  ['bank, banking', 'bancaire, banque, clientèle'],
  ['insurance', 'assurance'],
  ['real estate', 'immobilier'],
  ['journalist, editor, writer', 'journaliste, rédacteur'],
];

/** Of the names a trade has in French titles, the ones a site is asked for: the table lists the commonest first. */
const NAMES_ASKED = 2;

const NAMES = TRADES.map(([says, titles]) => ({
  says: namesIn(says).map(rootsOf),
  titles: namesIn(titles).map(rootsOf),
  asked: namesIn(titles).slice(0, NAMES_ASKED),
}));

function namesIn(list: string): string[] {
  return list.split(',').map((name) => name.trim());
}

/** Whether a French title names the trade a target role is about. */
export function frenchTitleNames(title: string, role: string): boolean {
  const inTitle = rootsOf(title);
  const inRole = rootsOf(role);
  const asked = [...inRole].filter((word) => !LINKS.has(word));
  const telling = asked.filter((word) => !SHARED.has(word));
  if (telling.some((word) => inTitle.has(word))) return true;
  if (telling.length === 0 && asked.length > 0 && asked.every((word) => inTitle.has(word))) return true;
  return NAMES.some(({ says, titles }) => says.some((name) => isIn(name, inRole)) && titles.some((name) => isIn(name, inTitle)));
}

/**
 * What a French site that answers keywords is asked for a target role. It
 * wants every word of a phrase in the ad, so a role goes out as the word that
 * names the trade: on annonces.nc "technicien support informatique" found
 * nothing and "informatique" 23 ads (2027-01-01). A trade of the table goes
 * out by its French names, and a role that names no trade as it stands.
 */
export function frenchSearchWords(role: string): readonly string[] {
  const inRole = rootsOf(role);
  const trade = NAMES.find(({ says }) => says.some((name) => isIn(name, inRole)));
  if (trade) return trade.asked;
  const words = role.match(/[\p{L}\p{N}-]+/gu) ?? [];
  return [words.find((word) => [...rootsOf(word)].some((root) => !LINKS.has(root) && !SHARED.has(root))) ?? role];
}

function isIn(name: ReadonlySet<string>, words: ReadonlySet<string>): boolean {
  return [...name].every((word) => words.has(word));
}
