import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { neon } from '@neondatabase/serverless';
import { env, exports } from 'cloudflare:workers';
import { beforeAll, describe, expect, inject, it } from 'vitest';

// Runs only when TEST_DATABASE_URL names a real database. See README.md.

const HOME = 'https://record.example.test';
const QUESTIONS: [query: string, keyWords?: string, since?: string, until?: string][] = [
  ['Where can I play pickleball?', 'pickleball courts parks recreation facilities'],
  ['Can I sell food I cook at home?', 'microenterprise home kitchen operations MEHKO cottage food permit ordinance'],
  ['What is the city doing about airport noise?', 'airport noise aircraft touch and go landing fees leaded fuel'],
  ['Did they raise the sewer rates?', 'sewer rate increase wastewater charges public hearing'],
  ['Who runs the 4th of July show?', 'fourth of july fireworks drone show community event', '2025-01-01'],
  ['What happened with the budget in 2024?', 'annual operating budget adoption fiscal year', '2024-01-01', '2024-12-31'],
  ['How many police officers are we hiring?', 'police department officers recruitment staffing'],
  ['New housing near me', 'housing element zoning residential development affordable units'],
  ['ORDINANCE NO. 3931'],
  ['Ordinance 3929'],
  ['homeless services', 'homelessness outreach shelter temporary housing village'],
  ['street repaving', 'street resurfacing pavement rehabilitation contract award'],
  ['gun store downtown', 'special development permit retail sales firearms ammunition appeal'],
  ['library hours'],
  ['trees on my street', 'street tree trimming removal urban forest maintenance'],
  ['water shortage rules', 'water conservation shortage contingency plan urban water management'],
  ['cannabis shops', 'cannabis marijuana retail dispensary business ordinance'],
  ['Who got appointed to commissions?', 'commission appointments vacancies city commissioners'],
  ['traffic safety', 'traffic signal speed limit crosswalk pedestrian safety'],
  ["What about the mayor's travel?", 'council travel expenses conference reimbursement'],
];

type Listed = { id: string }[];
const ids = (list: Listed) => list.map((item) => item.id);

describe.runIf(inject('realData'))('against a real database', () => {
  let client: Client;
  let requests = 0;
  // A new address for each request, so that the limit for one is not reached.
  const from = (url: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    headers.set('cf-connecting-ip', `address-${requests++}`);
    return exports.default.fetch(url, { ...init, headers });
  };

  beforeAll(async () => {
    client = new Client({ name: 'test', version: '1' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`${HOME}/mcp`), { fetch: (url, init) => from(String(url), init as RequestInit) }),
    );
  });

  it.each(QUESTIONS)('%s', { timeout: 60_000 }, async (query, key_words, since, until) => {
    const quoted = [query, key_words, since, until].map((value) => (value ? `'${value.replaceAll("'", "''")}'` : 'NULL'));
    const [row] = await neon((env as { DATABASE_URL: string }).DATABASE_URL).query(
      `SELECT search.find_decisions(${quoted.join(', ')}, 10) AS answer`,
    );
    const direct = ids((row as { answer: { results: Listed } }).answer.results);
    expect(direct.length).toBeGreaterThan(0);

    const input = Object.fromEntries(Object.entries({ key_words, since, until }).filter(([, value]) => value)) as Record<string, string>;
    const web = await from(`${HOME}/v1/search?${new URLSearchParams({ q: query, ...input })}`);
    expect(ids(((await web.json()) as { decisions: Listed }).decisions)).toEqual(direct);

    const tool = await client.callTool({ name: 'search', arguments: { query, ...input } });
    expect(ids((tool.structuredContent as { results: Listed }).results)).toEqual(direct);

    for (const id of direct) {
      const decision = await client.callTool({ name: 'fetch', arguments: { id } });
      expect(decision.structuredContent, id).toMatchObject({ id, text: expect.stringContaining(`Id: ${id}`) });
    }
  });
});
