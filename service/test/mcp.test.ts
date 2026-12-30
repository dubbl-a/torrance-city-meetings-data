import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { exports } from 'cloudflare:workers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeDatabase, refused, row, unreachable } from './fake-database.ts';
import dates from './fixtures/dates.json';
import blankVotes from './fixtures/decision-blank-votes.json';
import conflict from './fixtures/decision-conflict.json';
import consent from './fixtures/decision-consent.json';
import denied from './fixtures/decision-denied.json';
import fiveMotions from './fixtures/decision-five-motions.json';
import merged from './fixtures/decision-merged.json';
import withdrawn from './fixtures/decision-withdrawn.json';
import searchBlankVotes from './fixtures/search-blank-votes.json';
import nothing from './fixtures/search-nothing.json';
import pickleball from './fixtures/search-pickleball.json';

const HOME = 'https://record.example.test';
const GAPS = 'https://github.com/dubbl-a/torrance-city-meetings-data#known-gaps';
const about = { data_through: dates.data_through, last_published: dates.last_published, known_gaps: GAPS };

type Shown = { notes?: string[]; motions?: { text: string; counts: object; names: { blank: string[] } }[] };
type Era = 'current' | '2025';
type Fetched = { id: string; title: string; url: string; text: string; metadata: Record<string, string> };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function connect(era: Era = 'current', home = HOME) {
  const client = new Client(
    { name: 'test', version: '1' },
    era === 'current' ? { versionNegotiation: { mode: { pin: '2026-07-28' } } } : {},
  );
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${home}/mcp`), {
      fetch: (url, init) => exports.default.fetch(String(url), init as RequestInit),
    }),
  );
  return client;
}

async function call(name: string, args: Record<string, unknown>, era?: Era) {
  const client = await connect(era);
  return client.callTool({ name, arguments: args });
}

const textOf = (result: { content?: unknown }) => (result.content as { text: string }[])[0]?.text ?? '';

async function fetched(document: unknown): Promise<Fetched> {
  fakeDatabase(row({ decision: document, about: dates }));
  const result = await call('fetch', { id: 'an-id' });
  expect(result.isError, textOf(result)).toBeFalsy();
  return result.structuredContent as Fetched;
}

const post = (body: unknown, headers: Record<string, string> = {}) =>
  exports.default.fetch(`${HOME}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
const ping = { jsonrpc: '2.0', id: 1, method: 'ping' };

describe.each<Era>(['current', '2025'])('a %s client', (era) => {
  it('lists the two read-only tools', async () => {
    const { tools } = await (await connect(era)).listTools();
    expect(tools.map((tool) => tool.name)).toEqual(['search', 'fetch']);
    for (const tool of tools) {
      expect(tool.annotations).toMatchObject({ readOnlyHint: true, openWorldHint: false });
      expect(tool.outputSchema?.type).toBe('object');
      expect(tool.description?.length).toBeLessThan(4096);
      expect(tool.description).not.toContain('\u2014');
    }
    expect(tools[0]?.inputSchema.required).toEqual(['query']);
    expect(Object.keys(tools[0]?.inputSchema.properties ?? {})).toEqual(['query', 'key_words', 'since', 'until']);
    expect(tools[1]?.inputSchema.required).toEqual(['id']);
  });

  it('searches, and gets the same JSON twice', async () => {
    const asked = fakeDatabase(row({ answer: pickleball }));
    const result = await call(
      'search',
      { query: 'Where can I play?', key_words: 'pickleball courts', since: '2024-01-01', until: '2026-01-01' },
      era,
    );
    expect(result.isError).toBeFalsy();
    expect(JSON.parse(textOf(result))).toEqual(result.structuredContent);
    const found = result.structuredContent as { results: { id: string }[] };
    expect(found).toMatchObject({ ...about, items_matched: pickleball.items_matched, words_from: 'key_words' });
    expect(found.results.map((item) => item.id)).toEqual(pickleball.results.map((item) => item.id));
    expect(asked[0]?.params.map(String)).toEqual(['Where can I play?', 'pickleball courts', '2024-01-01', '2026-01-01', '10']);
  });

  it('fetches, and gets the same JSON twice', async () => {
    const asked = fakeDatabase(row({ decision: fiveMotions, about: dates }));
    const result = await call('fetch', { id: fiveMotions.id }, era);
    expect(JSON.parse(textOf(result))).toEqual(result.structuredContent);
    expect(result.structuredContent).toMatchObject({ id: fiveMotions.id, title: fiveMotions.title });
    expect(asked[0]?.params).toEqual([fiveMotions.id]);
  });
});

describe('the descriptions', () => {
  it('say what a blank vote is and where votes come from', async () => {
    const { tools } = await (await connect()).listTools();
    for (const { name, description } of tools) {
      expect(description, name).toContain('not a no or an absence');
      expect(description, name).toContain('has no value for that member');
      expect(description, name).toContain("city's minutes may still say");
      expect(description, name).toContain('machine transcript');
      expect(description, name).toContain('can be wrong');
      expect(description, name).not.toMatch(/record does not say|record is the city clerk's/);
    }
  });
});

describe('the search description', () => {
  it('says everything a model needs to read the results correctly', async () => {
    const { tools } = await (await connect()).listTools();
    const description = tools[0]?.description ?? '';
    for (const part of [
      'Always send key_words',
      '45',
      '38',
      '5 to 13 words',
      'microenterprise home kitchen operations MEHKO cottage food permit ordinance',
      'best match first',
      'can be about something else',
      'only way to filter by date',
      'not a no or an absence',
      'may still have been decided',
      'notes',
      'not shown is zero',
      'does not cover what else was said',
      'Use fetch',
    ]) {
      expect(description).toContain(part);
    }
  });
});

describe('search results', () => {
  it('link to the video at the moment, else to the agenda', async () => {
    fakeDatabase(row({ answer: pickleball }));
    const { results } = (await call('search', { query: 'pickleball' })).structuredContent as { results: { url: string }[] };
    const expected = pickleball.results.map(({ links }) =>
      links.video.offset_seconds === null ? links.agenda.url : links.video.url,
    );
    expect(results.map((item) => item.url)).toEqual(expected);
    expect(new Set(expected.map((url) => new URL(url).host)).size).toBe(2);
  });

  it('treat the first second of a recording as a moment', async () => {
    const [first] = pickleball.results;
    const links = { ...first?.links, video: { url: 'https://video.example.test/0', offset_seconds: 0 } };
    fakeDatabase(row({ answer: { ...pickleball, results: [{ ...first, links }] } }));
    const { results } = (await call('search', { query: 'pickleball' })).structuredContent as { results: { url: string }[] };
    expect(results[0]?.url).toBe('https://video.example.test/0');
  });

  it('fall back to the source when there is nothing else', async () => {
    const [first] = pickleball.results;
    const links = { video: null, agenda: null, source: first?.links.source };
    fakeDatabase(row({ answer: { ...pickleball, results: [{ ...first, links }] } }));
    const { results } = (await call('search', { query: 'pickleball' })).structuredContent as { results: { url: string }[] };
    expect(results[0]?.url).toBe(first?.links.source.url);
  });

  it('leave out what is empty and keep every note, blank vote and motion text', async () => {
    fakeDatabase(row({ answer: { ...pickleball, results: [...pickleball.results, ...searchBlankVotes.results] } }));
    const result = await call('search', { query: 'pickleball' });
    expect(textOf(result)).not.toMatch(/null|\[\]|\{\}|"(aye|no|absent|abstain|recused|blank)":0/);
    const { results } = result.structuredContent as { results: Shown[] };
    const sent: Required<Shown>[] = [...pickleball.results, ...searchBlankVotes.results];
    expect(results.map((item) => item.notes ?? [])).toEqual(sent.map((item) => item.notes));
    expect(results.map((item) => (item.motions ?? []).map((motion) => motion.text))).toEqual(
      sent.map((item) => item.motions.map((motion) => motion.text)),
    );
    const last = results.at(-1)?.motions?.[0];
    expect(last?.counts).toEqual({ blank: 7 });
    expect(last?.names.blank).toHaveLength(7);
    expect(results[0]).toMatchObject({ matched_by: 'words', rank: 1, meeting: pickleball.results[0]?.meeting });
  });

  it('give https addresses to a request over plain http', async () => {
    const [first] = pickleball.results;
    const links = { video: null, agenda: null, source: null };
    fakeDatabase(row({ answer: { ...pickleball, results: [{ ...first, links }] } }), row({ decision: fiveMotions, about: dates }));
    const client = await connect('current', 'http://record.example.test');
    const found = await client.callTool({ name: 'search', arguments: { query: 'pickleball' } });
    const { results } = found.structuredContent as { results: { url: string }[] };
    expect(results[0]?.url).toBe(`https://record.example.test/v1/decisions/${first?.id}`);
    const one = await client.callTool({ name: 'fetch', arguments: { id: fiveMotions.id } });
    expect((one.structuredContent as Fetched).metadata.json_url).toBe(`https://record.example.test/v1/decisions/${fiveMotions.id}`);
  });

  it('still say so when nothing matched', async () => {
    fakeDatabase(row({ answer: nothing }));
    const result = await call('search', { query: 'zzzqqx' });
    expect(result.structuredContent).toMatchObject({ results: [], items_matched: 0, ...about });
  });
});

describe('a fetched decision', () => {
  it('gives every motion with its own outcome, votes and sources', async () => {
    const { text, metadata, url } = await fetched(fiveMotions);
    for (const motion of fiveMotions.motions) {
      const from = text.indexOf(`Motion ${motion.number}\n`);
      const next = text.indexOf(`Motion ${motion.number + 1}\n`);
      const part = text.slice(from, next === -1 ? undefined : next);
      expect(from).toBeGreaterThan(-1);
      expect(part).toContain(motion.text);
      expect(part).toContain(`Outcome of the motion: ${motion.outcome}`);
      expect(part).toContain(motion.moved_by);
      expect(part).toContain(motion.seconded_by);
      for (const vote of motion.votes) {
        expect(part).toContain(`- ${vote.member}: ${vote.vote} (${vote.source.kind}, ${vote.source.url})`);
      }
    }
    expect(text).toContain('Votes: 5 aye, 2 no');
    expect(text).toContain(fiveMotions.title);
    expect(text).toContain(fiveMotions.meeting.date);
    expect(text).toContain(fiveMotions.links.agenda.url);
    expect(text).toContain(fiveMotions.links.source.url);
    expect(url).toBe(fiveMotions.links.video.url);
    expect(metadata).toMatchObject({
      ...about,
      meeting_date: '2024-09-24',
      item_number: '9A',
      json_url: `${HOME}/v1/decisions/${fiveMotions.id}`,
    });
    for (const value of Object.values(about)) expect(text).toContain(value);
  });

  it('shows what an approved motion to deny would have done', async () => {
    const { text } = await fetched(denied);
    expect(text).toContain('deny the appeal');
    expect(text.indexOf('deny the appeal')).toBeLessThan(text.indexOf('Outcome of the motion: approved'));
  });

  it('shows a blank vote as blank', async () => {
    const { text } = await fetched(blankVotes);
    for (const { member } of blankVotes.motions[0]?.votes ?? []) {
      expect(text).toContain(`- ${member}: blank, this record has no value for this member`);
    }
    expect(text).toContain("A blank is not a no or an absence. The city's minutes may still say how the member voted.");
    expect(text).toContain('Votes: 7 blank');
  });

  it('explains blanks only where there are some', async () => {
    expect((await fetched(fiveMotions)).text).not.toContain('A blank is');
  });

  it('says when a vote was read from a transcript of the recording', async () => {
    const { text } = await fetched(merged);
    const [vote] = merged.motions[0]?.votes ?? [];
    expect(text).toContain(
      `- ${vote?.member}: ${vote?.vote} (machine transcript of the clerk's announcement on the recording, ${vote?.source.url})`,
    );
    expect(text).not.toContain('(transcript,');
  });

  it('keeps every note and the disagreement in the record', async () => {
    const { text, url } = await fetched(consent);
    for (const note of consent.notes) expect(text).toContain(note);
    expect(url).toBe(consent.links.agenda.url);
    const other = await fetched(conflict);
    for (const note of conflict.notes) expect(other.text).toContain(note);
    expect(other.text).toContain(`record_conflict_note: ${conflict.motions[0]?.record_conflict_note}`);
  });

  it('gives identifiers and items with the same number', async () => {
    const { text } = await fetched({
      ...consent,
      identifiers: [{ type: 'ordinance', value: '3931', as_printed: 'ORDINANCE NO. 3931' }],
      same_number: ['torrance-ca/city-council/2025-11-18/8f-2'],
    });
    expect(text).toContain('ordinance 3931');
    expect(text).toContain('torrance-ca/city-council/2025-11-18/8f-2');
  });

  it('says when the id was merged into another item', async () => {
    const { id, text, metadata } = await fetched(merged);
    expect(id).toBe(merged.id);
    expect(metadata.redirected_from).toBe(merged.redirected_from);
    expect(text).toContain(merged.redirected_from);
  });
});

describe('a tool that cannot answer', () => {
  it.each([
    ['search', { query: '' }, 'query:'],
    ['search', { query: 'a'.repeat(501) }, '500'],
    ['search', { query: 'a', since: '2024-02-30' }, 'YYYY-MM-DD'],
    ['search', { query: 'a', since: '2025-01-02', until: '2025-01-01' }, 'since'],
    ['fetch', { id: 'a'.repeat(201) }, '200'],
  ])('refuses bad input to %s before any query, and says what to send', async (name, args, hint) => {
    const asked = fakeDatabase(row({ answer: pickleball }));
    const result = await call(name, args);
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain(hint);
    expect(asked).toHaveLength(0);
  });

  it.each([
    ['search', { query: 'a', from: '2024-01-01' }, '"from" is not a name that works here. The names that work are query, key_words, since, until'],
    ['fetch', { id: 'a', utm_source: 'x' }, '"utm_source" is not a name that works here. The names that work are id'],
  ])('refuses a name that %s does not know, and lists the ones that work', async (name, args, message) => {
    const asked = fakeDatabase(row({ answer: pickleball }));
    const result = await call(name, args);
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain(message);
    expect(asked).toHaveLength(0);
  });

  it('says so for an unknown and a withdrawn id', async () => {
    fakeDatabase(row({ decision: null, about: dates }), row({ decision: withdrawn, about: dates }));
    const unknown = await call('fetch', { id: 'nope' });
    expect(unknown.isError).toBe(true);
    expect(textOf(unknown)).toContain('search');
    const gone = await call('fetch', { id: withdrawn.id });
    expect(gone.isError).toBe(true);
    expect(textOf(gone)).toContain(withdrawn.withdrawn_on);
  });

  it.each([
    ['the connection fails', unreachable],
    ['Postgres refuses the query', refused('42883', 'secret-host detail')],
  ])('never repeats the reason when %s', async (_, failure) => {
    fakeDatabase(failure);
    const result = await call('search', { query: 'parks' });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain('again');
    expect(textOf(result)).not.toMatch(/secret-host|ECONN/);
  });
});

describe('POST /mcp', () => {
  it('refuses a request from another website, and serves its own', async () => {
    for (const origin of ['https://elsewhere.example.test', 'null']) {
      expect((await post(ping, { origin })).status, origin).toBe(403);
    }
    expect((await post(ping, { origin: HOME })).status).toBe(200);
    expect((await post(ping)).status).toBe(200);
  });

  it('refuses GET, a body over 32 KB, and a body that is not JSON', async () => {
    expect((await exports.default.fetch(`${HOME}/mcp`)).status).toBe(405);
    expect((await post({ ...ping, params: { padding: 'a'.repeat(32 * 1024) } })).status).toBe(413);
    expect((await post('{')).status).toBe(400);
  });

  it('measures a body sent without a length', async () => {
    const body = new Response(JSON.stringify({ ...ping, params: { padding: 'a'.repeat(32 * 1024) } })).body;
    const response = await exports.default.fetch(
      new Request(`${HOME}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json' }, body }),
    );
    expect(response.status).toBe(413);
  });

  it('does not hold a stream open', async () => {
    const response = await post(
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'subscriptions/listen',
        params: {
          notifications: { toolsListChanged: true },
          _meta: {
            'io.modelcontextprotocol/protocolVersion': '2026-07-28',
            'io.modelcontextprotocol/clientInfo': { name: 'test', version: '1' },
            'io.modelcontextprotocol/clientCapabilities': {},
          },
        },
      },
      { 'mcp-protocol-version': '2026-07-28', 'mcp-method': 'subscriptions/listen' },
    );
    expect(await response.text()).toContain('Subscription limit reached');
  });
});
