import { exports } from 'cloudflare:workers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import config from '../cloudflare.config.ts';
import { fakeDatabase, refused, row } from './fake-database.ts';
import dates from './fixtures/dates.json';
import consent from './fixtures/decision-consent.json';
import pickleball from './fixtures/search-pickleball.json';

const HOME = 'https://record.example.test';

const from = (address: string, path: string, init: RequestInit = {}) =>
  exports.default.fetch(`${HOME}${path}`, { ...init, headers: { ...init.headers, 'cf-connecting-ip': address } });
const post = (address: string, body: unknown) =>
  from(address, '/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify(body),
  });
const callTool = (name: string, args: unknown) => ({
  jsonrpc: '2.0',
  id: 1,
  method: 'tools/call',
  params: { name, arguments: args },
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the log', () => {
  const lines = () => {
    const written: string[] = [];
    for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, level).mockImplementation((...parts: unknown[]) => {
        written.push(parts.map((part) => (part instanceof Error ? `${part.stack}` : JSON.stringify(part))).join(' '));
      });
    }
    return written;
  };

  it('has one line per request, with the route, status, time and number of results', async () => {
    const written = lines();
    fakeDatabase(row({ answer: pickleball }), row({ answer: pickleball }), row({ decision: consent, about: dates }));
    await from('192.0.2.10', '/v1/search?q=zebra');
    await post('192.0.2.10', callTool('search', { query: 'zebra' }));
    await from('192.0.2.10', '/v1/decisions/zebra');
    await from('192.0.2.10', '/zebra');
    expect(written.map((line) => JSON.parse(line))).toEqual([
      { route: '/v1/search', status: 200, ms: expect.any(Number), results: 3 },
      { route: '/mcp', status: 200, ms: expect.any(Number), results: 3 },
      { route: '/v1/decisions', status: 200, ms: expect.any(Number), results: 1 },
      { route: 'other', status: 404, ms: expect.any(Number), results: 0 },
    ]);
    expect(written.join()).not.toMatch(/zebra|192\.0\.2/);
  });

  it('never holds the question or the id, even when something fails', async () => {
    const written = lines();
    fakeDatabase(refused('42883', 'zebra is not a function'));
    await from('192.0.2.11', '/v1/search?q=zebra');
    await from('192.0.2.11', '/v1/search?q=zebra&limit=zebra');
    await from('192.0.2.11', '/v1/decisions/zebra');
    await post('192.0.2.11', callTool('search', { query: 'zebra' }));
    await post('192.0.2.11', callTool('search', { query: 'zebra', since: 'zebra' }));
    await post('192.0.2.11', callTool('fetch', { id: 'zebra' }));
    await post('192.0.2.11', callTool('zebra', {}));
    await post('192.0.2.11', { zebra: 1 });
    expect(written).toHaveLength(8);
    expect(written.join()).not.toMatch(/zebra|192\.0\.2/);
  });
});

describe('the limits', () => {
  it('stop one address after 120 requests a minute, and nobody else', async () => {
    const asked = fakeDatabase(row({ answer: pickleball }));
    const statuses = await Promise.all(Array.from({ length: 121 }, async () => (await from('192.0.2.1', '/v1/search?q=a')).status));
    expect(statuses.filter((status) => status === 200)).toHaveLength(120);
    const refusal = await from('192.0.2.1', '/v1/search?q=a');
    expect(refusal.status).toBe(429);
    expect(refusal.headers.get('retry-after')).toBe('60');
    expect(await refusal.json()).toEqual({ error: { status: 429, message: expect.stringContaining('minute') } });
    expect(asked).toHaveLength(120);

    const tool = await post('192.0.2.1', { jsonrpc: '2.0', id: 1, method: 'ping' });
    expect(tool.status).toBe(429);
    expect(tool.headers.get('retry-after')).toBe('60');
    expect(await tool.json()).toMatchObject({ jsonrpc: '2.0', error: { message: expect.stringContaining('minute') } });

    expect((await from('192.0.2.2', '/v1/search?q=a')).status).toBe(200);
  });

  it('count every call in a request that holds many', async () => {
    const many = Array.from({ length: 100 }, (_, id) => ({ jsonrpc: '2.0', id, method: 'ping' }));
    expect((await post('192.0.2.3', many)).status).toBe(200);
    expect((await post('192.0.2.3', many)).status).toBe(200);
    expect((await post('192.0.2.3', many)).status).toBe(429);
  });

  it('stop everybody after 1,000 requests a minute', async () => {
    fakeDatabase(row({ answer: pickleball }));
    const statuses: number[] = [];
    for (let person = 0; person < 20; person++) {
      statuses.push(
        ...(await Promise.all(
          Array.from({ length: 50 }, async () => (await from(`198.51.100.${person}`, '/v1/search?q=a')).status),
        )),
      );
    }
    expect(statuses).toContain(200);
    expect((await from('203.0.113.9', '/v1/search?q=a')).status).toBe(429);
    expect((await from('203.0.113.9', '/')).status).toBe(200);
  });

  it('are the ones that were agreed', () => {
    expect(config.worker.env.PER_ADDRESS.simple).toEqual({ limit: 120, period: 60 });
    expect(config.worker.env.OVERALL.simple).toEqual({ limit: 1000, period: 60 });
  });
});

describe('the settings', () => {
  it('record no address, no question and no preview', () => {
    expect(config.worker.observability).toMatchObject({
      redactQueryString: true,
      logs: { enabled: true, invocationLogs: false },
      traces: { enabled: false },
    });
    expect(config.worker.previewUrls).toBe(false);
    expect(config.worker.cache).toEqual({ enabled: true });
    expect(config.worker.env.DATABASE_URL).toEqual({ type: 'secret' });
  });
});
