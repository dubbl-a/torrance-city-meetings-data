import { exports } from 'cloudflare:workers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeDatabase, refused, row, unreachable } from './fake-database.ts';
import dates from './fixtures/dates.json';
import fiveMotions from './fixtures/decision-five-motions.json';
import merged from './fixtures/decision-merged.json';
import withdrawn from './fixtures/decision-withdrawn.json';
import pickleball from './fixtures/search-pickleball.json';

const HOME = 'https://record.example.test';
const GAPS = 'https://github.com/dubbl-a/torrance-city-meetings-data#known-gaps';

const ask = (path: string, init?: RequestInit) => exports.default.fetch(`${HOME}${path}`, init);
const errorOf = async (response: Response) =>
  ((await response.json()) as { error: { status: number; message: string } }).error;

const search = row({ answer: pickleball });
const decision = (document: unknown) => row({ decision: document, about: dates });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('GET /v1/search', () => {
  it('asks the database for exactly what was asked and names the list', async () => {
    const asked = fakeDatabase(search);
    const response = await ask(
      '/v1/search?q=Where%20can%20I%20play%3F&key_words=pickleball+courts&since=2024-01-01&until=2024-12-31&limit=3',
    );
    expect(response.status).toBe(200);
    const { results, ...rest } = pickleball;
    expect(await response.json()).toEqual({ decisions: results, ...rest, known_gaps: GAPS });
    expect(asked).toHaveLength(1);
    expect(asked[0]?.query).toContain('search.find_decisions');
    expect(asked[0]?.params.map(String)).toEqual(['Where can I play?', 'pickleball courts', '2024-01-01', '2024-12-31', '3']);
  });

  it('returns ten results and no filter unless told otherwise', async () => {
    const asked = fakeDatabase(search);
    await ask('/v1/search?q=parks');
    expect(asked[0]?.params).toEqual(['parks', null, null, null, expect.anything()]);
    expect(String(asked[0]?.params[4])).toBe('10');
  });

  it.each([
    ['no question', '', 'q:'],
    ['a blank question', 'q=%20', 'q:'],
    ['a long question', `q=${'a'.repeat(501)}`, '500'],
    ['long key words', `q=a&key_words=${'a'.repeat(501)}`, '500'],
    ['a null character', 'q=a%00b', 'null'],
    ['a day that does not exist', 'q=a&since=2024-02-30', 'YYYY-MM-DD'],
    ['the year zero', 'q=a&since=0000-01-01', 'YYYY-MM-DD'],
    ['a date in words', 'q=a&until=tomorrow', 'YYYY-MM-DD'],
    ['dates in the wrong order', 'q=a&since=2025-01-02&until=2025-01-01', 'since'],
    ['a limit of none', 'q=a&limit=0', '1 to 25'],
    ['a limit over 25', 'q=a&limit=26', '1 to 25'],
    ['a fraction', 'q=a&limit=2.5', '1 to 25'],
    ['a limit in words', 'q=a&limit=ten', '1 to 25'],
  ])('refuses %s before any query, and says what to send', async (_, query, hint) => {
    const asked = fakeDatabase(search);
    const response = await ask(`/v1/search?${query}`);
    expect(response.status).toBe(400);
    const error = await errorOf(response);
    expect(error.status).toBe(400);
    expect(error.message).toContain(hint);
    expect(asked).toHaveLength(0);
  });

  it.each([
    ['from=2024-01-01', '"from" is not a name that works here'],
    ['query=b', '"query" is not a name that works here'],
    ['from=2024-01-01&to=2024-12-31', '"from", "to" are not names that work here'],
  ])('refuses a name it does not know, so that no filter is dropped (%s)', async (extra, named) => {
    const asked = fakeDatabase(search);
    const response = await ask(`/v1/search?q=a&${extra}`);
    expect(response.status).toBe(400);
    expect((await errorOf(response)).message).toBe(`${named}. The names that work are q, key_words, since, until, limit.`);
    expect(asked).toHaveLength(0);
  });

  it('refuses a name sent twice, so that neither value is dropped', async () => {
    const asked = fakeDatabase(search);
    const response = await ask('/v1/search?q=a&since=2024-01-01&since=2023-01-01');
    expect(response.status).toBe(400);
    expect((await errorOf(response)).message).toBe('Send each name once.');
    expect(asked).toHaveLength(0);
  });

  it('ignores the utm_ names that AI apps add to links', async () => {
    const asked = fakeDatabase(search);
    expect((await ask('/v1/search?q=a&utm_source=chatgpt.com')).status).toBe(200);
    expect(asked).toHaveLength(1);
  });

  it('accepts the largest input it says it accepts', async () => {
    fakeDatabase(search);
    const words = 'a'.repeat(500);
    const response = await ask(`/v1/search?q=${words}&key_words=${words}&since=2024-02-29&until=2024-02-29&limit=25`);
    expect(response.status).toBe(200);
  });
});

describe('GET /v1/decisions/<id>', () => {
  it.each(['/v1/decisions/torrance-ca/city-council/2024-09-24/9a', '/v1/decisions/torrance-ca%2Fcity-council%2F2024-09-24%2F9a'])(
    'returns the decision as the database gives it, with the dates (%s)',
    async (path) => {
      const asked = fakeDatabase(decision(fiveMotions));
      const response = await ask(path);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        ...fiveMotions,
        data_through: dates.data_through,
        last_published: dates.last_published,
        known_gaps: GAPS,
      });
      expect(asked).toHaveLength(1);
      expect(asked[0]?.params).toEqual(['torrance-ca/city-council/2024-09-24/9a']);
    },
  );

  it('ignores query parameters, which AI apps add to links', async () => {
    const asked = fakeDatabase(decision(fiveMotions));
    const response = await ask('/v1/decisions/torrance-ca/city-council/2024-09-24/9a?utm_source=chatgpt.com');
    expect(response.status).toBe(200);
    expect(asked[0]?.params).toEqual(['torrance-ca/city-council/2024-09-24/9a']);
  });

  it('returns the item a merged id now belongs to', async () => {
    fakeDatabase(decision(merged));
    const response = await ask('/v1/decisions/torrance-ca/city-council/2026-07-14/9z');
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      id: 'torrance-ca/city-council/2026-07-14/9a',
      redirected_from: 'torrance-ca/city-council/2026-07-14/9z',
    });
  });

  it('answers 404 for an unknown id and 410 for a withdrawn one', async () => {
    fakeDatabase(decision(null), decision(withdrawn));
    const unknown = await ask('/v1/decisions/nope');
    expect(unknown.status).toBe(404);
    expect((await errorOf(unknown)).message).toContain('search');
    const gone = await ask('/v1/decisions/torrance-ca/city-council/2026-07-14/9y');
    expect(gone.status).toBe(410);
    expect((await errorOf(gone)).message).toContain('2026-12-29');
  });

  it.each([
    ['no id', ''],
    ['a long id', 'a'.repeat(201)],
    ['a broken escape', '%E0%A4%A'],
  ])('refuses %s before any query', async (_, id) => {
    const asked = fakeDatabase(decision(fiveMotions));
    const response = await ask(`/v1/decisions/${id}`);
    expect(response.status).toBe(400);
    expect((await errorOf(response)).message).toContain('id:');
    expect(asked).toHaveLength(0);
  });

  it('accepts an id of 200 characters', async () => {
    fakeDatabase(decision(fiveMotions));
    expect((await ask(`/v1/decisions/${'a'.repeat(200)}`)).status).toBe(200);
  });
});

describe('when the database fails', () => {
  it('tries once more after a failed connection', async () => {
    const asked = fakeDatabase(unreachable, search);
    expect((await ask('/v1/search?q=parks')).status).toBe(200);
    expect(asked).toHaveLength(2);
  });

  it.each([
    ['the network', unreachable],
    ['the proxy', () => new Response('secret-host is asleep', { status: 502 })],
    ['Postgres starting up', refused('57P03', 'secret-host is starting up')],
  ])('answers 503 without the reason when %s keeps failing', async (_, failure) => {
    const asked = fakeDatabase(failure);
    const response = await ask('/v1/search?q=parks');
    expect(response.status).toBe(503);
    expect(await response.text()).not.toMatch(/secret-host|ECONN|asleep/);
    expect(asked).toHaveLength(2);
  });

  it.each([
    ['57014', 503],
    ['53000', 503],
    ['42883', 500],
  ])('never repeats a query that Postgres refused (%s)', async (code, status) => {
    const asked = fakeDatabase(refused(code, 'secret detail'));
    const response = await ask('/v1/search?q=parks');
    expect(response.status).toBe(status);
    expect(await response.text()).not.toContain('secret detail');
    expect(asked).toHaveLength(1);
  });

  it('gives up on a query that does not answer in time', async () => {
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    const limit = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => timeout(20));
    const asked = fakeDatabase(
      (init) => new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(init.signal?.reason))),
    );
    expect((await ask('/v1/search?q=parks')).status).toBe(503);
    expect(limit).toHaveBeenCalledWith(10_000);
    expect(asked).toHaveLength(1);
  });
});

describe('every web answer', () => {
  it('may be kept for five minutes and no longer when it succeeded, and never when it failed', async () => {
    fakeDatabase(search);
    for (const path of ['/', '/robots.txt', '/v1/search?q=parks']) {
      expect((await ask(path)).headers.get('cache-control'), path).toBe('public, max-age=300, must-revalidate');
    }
    for (const path of ['/nowhere', '/v1/search']) {
      expect((await ask(path)).headers.get('cache-control'), path).toBe('no-store');
    }
  });

  it('may be read by any web page under /v1, errors too', async () => {
    fakeDatabase(search);
    expect((await ask('/v1/search?q=parks')).headers.get('access-control-allow-origin')).toBe('*');
    expect((await ask('/v1/search')).headers.get('access-control-allow-origin')).toBe('*');
    expect((await ask('/')).headers.get('access-control-allow-origin')).toBeNull();
  });

  it.each(['/', '/robots.txt', '/v1/search?q=a', '/v1/decisions/a'])('only answers GET at %s', async (path) => {
    const asked = fakeDatabase(search);
    const response = await ask(path, { method: 'POST' });
    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('GET, HEAD');
    expect((await errorOf(response)).status).toBe(405);
    expect(asked).toHaveLength(0);
  });

  it('answers HEAD as it would GET', async () => {
    fakeDatabase(search);
    expect((await ask('/v1/search?q=parks', { method: 'HEAD' })).status).toBe(200);
  });

  it('refuses a body over 32 KB', async () => {
    const response = await ask('/v1/search?q=a', { method: 'POST', body: 'a'.repeat(32 * 1024 + 1) });
    expect(response.status).toBe(413);
    expect((await errorOf(response)).message).toContain('32 KB');
  });

  it('says where to go from an address that does not exist', async () => {
    const response = await ask('/v1/motions');
    expect(response.status).toBe(404);
    expect((await errorOf(response)).message).toContain('/v1/search');
  });
});

describe('the home page and robots.txt', () => {
  it('says what this is, how to connect, what is missing and where to report', async () => {
    const response = await ask('/');
    expect(response.headers.get('content-type')).toContain('text/html');
    const page = await response.text();
    for (const part of [
      `${HOME}/mcp`,
      `${HOME}/v1/search?q=`,
      `${HOME}/v1/decisions/torrance-ca/city-council/`,
      'Claude',
      'ChatGPT',
      'Codex',
      'User-Agent',
      'error 1010',
      'does not cover',
      'no value for that member',
      "city's minutes may still say",
      'not a no or an absence',
      'machine transcript',
      'can be wrong',
      GAPS,
      'https://github.com/dubbl-a/torrance-city-meetings-data/issues',
    ]) {
      expect(page).toContain(part);
    }
    expect(page).not.toMatch(/record does not say|City Clerk's published record/);
    expect(page).not.toContain('\u2014');
  });

  it.each(['http://record.example.test/', 'http://record.example.test:8080/', 'https://record.example.test:8443/'])('gives the plain https address whatever the request used, because the page may be cached for others (%s)', async (asked) => {
    const page = await (await exports.default.fetch(asked)).text();
    expect(page).toContain('https://record.example.test/mcp');
    expect(page).toContain('https://record.example.test/v1/search?q=');
    expect(page).toContain('https://record.example.test/v1/decisions/');
    expect(page).not.toContain('http://record.example.test');
    expect(page).not.toContain('record.example.test:');
  });

  it.each(['http://localhost:4321', 'http://127.0.0.1:4321', 'http://[::1]:4321'])('keeps plain http on this machine (%s)', async (home) => {
    expect(await (await exports.default.fetch(`${home}/`)).text()).toContain(`${home}/mcp`);
  });

  it('lets crawlers read the home page and nothing else', async () => {
    expect(await (await ask('/robots.txt')).text()).toBe('User-agent: *\nAllow: /$\nDisallow: /\n');
  });
});
