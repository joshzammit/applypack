import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { HttpError } from '../http';
import type { NormalizedJob } from '../types';
import { EMPTY_CONTEXT, type FetchContext } from './fetch-context';
import type { KeptList } from './kept-list';
import { NOTHING_TO_STORE, readListed, readPage, type ListedSite, type OpenedMemory } from './listed-pages';

const posting = (id: string): NormalizedJob => ({
  companyId: 1,
  externalId: id,
  title: `Offre ${id}`,
  url: `https://site.example/${id}`,
  location: 'Nouvelle-Calédonie',
  description: 'Les premiers mots…',
  postedAt: new Date('2027-01-01T00:00:00Z'),
  employer: null,
});

/** A site of three pages, two offers each, that writes down what it was asked. */
function fakeSite(opts: { cap?: number; gone?: string; memory?: OpenedMemory; pages?: string[][] } & Pick<ListedSite, 'query' | 'notes' | 'whole'> = {}) {
  const asked: string[] = [];
  const cap = opts.cap ?? 10;
  const pages = opts.pages ?? [['a', 'b'], ['c', 'd'], ['e', 'f']];
  const site = {
    source: 'site.example',
    page: async (n: number) => {
      asked.push(`page ${n + 1}`);
      return { rows: pages[n]!.map(posting), more: n + 1 < pages.length };
    },
    query: opts.query,
    notes: opts.notes,
    whole: opts.whole,
    open: async (job: NormalizedJob) => {
      asked.push(job.externalId);
      if (job.externalId === opts.gone) throw new HttpError('HTTP 404', 404, job.url);
      return { description: `Texte de ${job.externalId}` };
    },
    memory: opts.memory ?? new Map(),
    cap: { tick: cap, manual: cap },
  };
  return { site, asked };
}

const wants = (...ids: string[]) => async (rows: readonly NormalizedJob[]) =>
  new Set(rows.map((job) => job.externalId).filter((id) => ids.includes(id)));

const textOf = (jobs: NormalizedJob[]) => jobs.map((job) => (job.unread ? `${job.externalId} unread` : job.description));

describe('readListed', () => {
  it('opens the postings a search wants and says of the others that they were not read', async () => {
    const { site, asked } = fakeSite();
    const jobs = await readListed(site, { ...EMPTY_CONTEXT, worthOpening: wants('b', 'e') });
    assert.deepEqual(textOf(jobs), ['a unread', 'Texte de b', 'c unread', 'd unread', 'Texte de e', 'f unread']);
    assert.deepEqual(asked, ['page 1', 'page 2', 'page 3', 'b', 'e']);
  });

  it('opens a bounded number, and the next read goes on from there', async () => {
    const memory: OpenedMemory = new Map();
    const first = fakeSite({ cap: 2, memory });
    assert.deepEqual(textOf(await readListed(first.site, { ...EMPTY_CONTEXT, worthOpening: wants('a', 'b', 'c') })).slice(0, 3), ['Texte de a', 'Texte de b', 'c unread']);
    // Nothing was stored in between: what was read is remembered, not asked for again.
    const second = fakeSite({ cap: 2, memory });
    assert.deepEqual(textOf(await readListed(second.site, { ...EMPTY_CONTEXT, worthOpening: wants('a', 'b', 'c') })).slice(0, 3), ['Texte de a', 'Texte de b', 'Texte de c']);
    assert.deepEqual(second.asked.slice(3), ['c']);
  });

  it('reads the list no further than it can open while somebody waits', async () => {
    const { site, asked } = fakeSite({ cap: 2 });
    const jobs = await readListed(site, { ...EMPTY_CONTEXT, manual: true, worthOpening: wants('b', 'd', 'f') });
    assert.deepEqual(asked, ['page 1', 'page 2', 'b', 'd']);
    assert.equal(jobs.length, 4);
  });

  it('leaves out a page taken down since it was listed, and does not ask for it again', async () => {
    const memory: OpenedMemory = new Map();
    const jobs = await readListed(fakeSite({ gone: 'a', memory, pages: [['a', 'b']] }).site, EMPTY_CONTEXT);
    assert.deepEqual(textOf(jobs), ['Texte de b']);
    assert.equal(memory.get('a'), NOTHING_TO_STORE);
    const again = fakeSite({ gone: 'a', memory, pages: [['a', 'b']] });
    await readListed(again.site, EMPTY_CONTEXT);
    assert.deepEqual(again.asked, ['page 1']);
  });

  it('meets once a posting two pages list', async () => {
    const { site, asked } = fakeSite({ pages: [['a', 'b'], ['b', 'c']] });
    assert.deepEqual((await readListed(site, EMPTY_CONTEXT)).map((job) => job.externalId), ['a', 'b', 'c']);
    assert.deepEqual(asked, ['page 1', 'page 2', 'a', 'b', 'c']);
  });

  it('fails when not one of the pages it opened was a posting', async () => {
    const { site } = fakeSite();
    await assert.rejects(readListed({ ...site, open: async () => null }, EMPTY_CONTEXT), /site\.example/);
  });
});

describe('readListed while somebody waits', () => {
  /** A source's row between two reads, with what the database makes of the list it keeps. */
  const keptRow = () => {
    let kept: unknown = null;
    return {
      list: (): FetchContext['list'] => ({ kept, keep: async (list: KeptList) => void (kept = JSON.parse(JSON.stringify(list))) }),
      ageBy: (ms: number) => {
        const list = kept as KeptList;
        kept = { ...list, readAt: new Date(Date.parse(list.readAt) - ms).toISOString() };
      },
    };
  };
  const waiting = { ...EMPTY_CONTEXT, manual: true };

  it('asks for what was put up since the last read, and judges again what that one knew', async () => {
    const row = keptRow();
    await readListed(fakeSite().site, { ...EMPTY_CONTEXT, worthOpening: wants('b'), list: row.list() });
    const { site, asked } = fakeSite({ pages: [['new', 'a'], ['b', 'c'], ['d', 'e'], ['f']] });
    // The search was changed in between: it wants an offer the last read had turned away.
    const jobs = await readListed(site, { ...waiting, worthOpening: wants('new', 'e'), list: row.list() });
    assert.deepEqual(asked, ['page 1', 'new', 'e']);
    assert.deepEqual(textOf(jobs), ['Texte de new', 'a unread', 'b unread', 'c unread', 'd unread', 'Texte de e', 'f unread']);
    assert.deepEqual(jobs.find((job) => job.externalId === 'f')?.postedAt, posting('f').postedAt);
  });

  it('reads on while a page ends on an offer it never met', async () => {
    const row = keptRow();
    await readListed(fakeSite().site, { ...EMPTY_CONTEXT, worthOpening: wants(), list: row.list() });
    const { site, asked } = fakeSite({ pages: [['n1', 'n2'], ['n3', 'a'], ['b', 'c'], ['d', 'e'], ['f']] });
    assert.equal((await readListed(site, { ...waiting, worthOpening: wants(), list: row.list() })).length, 9);
    assert.deepEqual(asked, ['page 1', 'page 2']);
  });

  it('asks a site for each of its words again when its first page is all new', async () => {
    const row = keptRow();
    await readListed(fakeSite({ query: 'vendeur' }).site, { ...EMPTY_CONTEXT, worthOpening: wants(), list: row.list() });
    const { site, asked } = fakeSite({ query: 'vendeur', pages: [['n1', 'n2'], ['n1', 'c'], ['n3', 'e']] });
    const jobs = await readListed(site, { ...waiting, worthOpening: wants('n3'), list: row.list() });
    assert.deepEqual(asked, ['page 1', 'page 2', 'page 3', 'n3']);
    assert.deepEqual(textOf(jobs), ['n1 unread', 'n2 unread', 'c unread', 'Texte de n3', 'e unread']);
  });

  it('goes on with the page the last read stopped before', async () => {
    const row = keptRow();
    const first = fakeSite({ cap: 2 });
    await readListed(first.site, { ...waiting, worthOpening: wants('a', 'd', 'f'), list: row.list() });
    assert.deepEqual(first.asked, ['page 1', 'page 2', 'a', 'd']);
    const second = fakeSite({ cap: 2 });
    await readListed(second.site, { ...waiting, worthOpening: wants('f'), list: row.list() });
    assert.deepEqual(second.asked, ['page 1', 'page 3', 'f']);
    const third = fakeSite({ cap: 2 });
    await readListed(third.site, { ...waiting, worthOpening: wants(), list: row.list() });
    assert.deepEqual(third.asked, ['page 1']);
  });

  it('reads the list whole on the tick, a day later, and when it asks with other words', async () => {
    const whole = ['page 1', 'page 2', 'page 3'];
    const row = keptRow();
    const read = async (query: string, context: FetchContext) => {
      const { site, asked } = fakeSite({ query });
      await readListed(site, { ...context, worthOpening: wants(), list: row.list() });
      return asked;
    };
    assert.deepEqual(await read('vendeur', EMPTY_CONTEXT), whole);
    assert.deepEqual(await read('vendeur', waiting), ['page 1']);
    assert.deepEqual(await read('vendeur', EMPTY_CONTEXT), whole);
    assert.deepEqual(await read('cuisinier', waiting), whole);
    // A read that met the kept list does not make it any younger.
    row.ageBy(23 * 60 * 60 * 1000);
    assert.deepEqual(await read('cuisinier', waiting), ['page 1']);
    row.ageBy(2 * 60 * 60 * 1000);
    assert.deepEqual(await read('cuisinier', waiting), whole);
  });

  it('calls the list whole only when it read every page of it', async () => {
    const row = keptRow();
    const counts: number[] = [];
    const whole = (met: number) => void counts.push(met);
    await readListed(fakeSite({ whole }).site, { ...EMPTY_CONTEXT, worthOpening: wants(), list: row.list() });
    assert.deepEqual(counts, [6]);
    await readListed(fakeSite({ whole }).site, { ...waiting, worthOpening: wants(), list: row.list() });
    await readListed(fakeSite({ whole, cap: 1 }).site, { ...waiting, worthOpening: wants('a') });
    assert.deepEqual(counts, [6]);
  });

  it('keeps what the list says of an offer beyond its row', async () => {
    const row = keptRow();
    await readListed(fakeSite({ notes: new Map([['e', 'PAITA']]) }).site, { ...EMPTY_CONTEXT, worthOpening: wants(), list: row.list() });
    const notes = new Map<string, string>();
    await readListed(fakeSite({ notes }).site, { ...waiting, worthOpening: wants(), list: row.list() });
    assert.deepEqual([...notes], [['e', 'PAITA']]);
  });
});

describe('readPage', () => {
  const GAP_MS = 10_000;
  /** Whatever a timer that fired set going, run to its end. */
  const settled = () => new Promise((resolve) => setImmediate(resolve));

  it('asks for the page a visitor sees, in French, and waits between two requests to one site', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    const asked: string[] = [];
    t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
      const headers = new Headers(init.headers);
      assert.equal(headers.get('accept'), 'text/html');
      assert.equal(headers.get('accept-language'), 'fr');
      asked.push(url);
      return new Response('<p>Bonjour</p>');
    });
    assert.equal(await readPage('https://pace.example/1', GAP_MS), '<p>Bonjour</p>');
    // Another site is not made to wait.
    await readPage('https://other.example/1', GAP_MS);
    const again = readPage('https://pace.example/2', GAP_MS);
    t.mock.timers.tick(GAP_MS - 1);
    await settled();
    assert.deepEqual(asked, ['https://pace.example/1', 'https://other.example/1']);
    t.mock.timers.tick(1);
    await again;
    assert.equal(asked.at(-1), 'https://pace.example/2');
  });

  it('keeps the pace after a failure too', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    let asked = 0;
    t.mock.method(globalThis, 'fetch', async () => new Response('', { status: ++asked === 1 ? 404 : 200 }));
    await assert.rejects(readPage('https://failing.example/1', GAP_MS), /HTTP 404/);
    const again = readPage('https://failing.example/2', GAP_MS);
    t.mock.timers.tick(GAP_MS - 1);
    await settled();
    assert.equal(asked, 1);
    t.mock.timers.tick(1);
    await again;
    assert.equal(asked, 2);
  });

  it('refuses a page of another site', async (t) => {
    t.mock.method(globalThis, 'fetch', async () =>
      Object.defineProperty(new Response('Connexion'), 'url', { value: 'https://login.example/' }));
    await assert.rejects(readPage('https://moved.example/1', 0), /moved\.example: the read was sent away to login\.example/);
  });
});
