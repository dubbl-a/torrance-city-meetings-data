import { originValidationResponse, readRequestBody } from '@modelcontextprotocol/server';
import type { z } from 'zod';
import { FAILED, findDecisions, getDecision, Problem } from './database.ts';
import { freshness, KNOWN_GAPS } from './decisions.ts';
import { homePage, ROBOTS } from './home.ts';
import { decisionInput, webSearchInput } from './input.ts';
import { mcpError, serveMcp } from './mcp.ts';

type Env = { DATABASE_URL: string; PER_ADDRESS: RateLimit; OVERALL: RateLimit };
type Answer = { response: Response; results?: number };

const LARGEST_BODY = 32 * 1024;
const TOO_LARGE = 'The request is too large. Send 32 KB or less.';
const ONE_MESSAGE = 'Send one message per request. A JSON array of messages is not accepted.';
const TOO_MANY = 'Too many requests. Wait a minute, then try again.';
const DECISIONS = '/v1/decisions/';
const THIS_MACHINE = ['localhost', '127.0.0.1', '[::1]'];

export default {
  async fetch(request, env): Promise<Response> {
    const started = Date.now();
    const url = new URL(request.url);
    const route = routeOf(url.pathname);
    let answer: Answer;
    try {
      answer = route === '/mcp' ? await mcp(request, url, env) : await web(request, url, route, env);
    } catch (error) {
      const { status, message } = error instanceof Problem ? error : new Problem(500, FAILED);
      answer = { response: Response.json({ error: { status, message } }, { status }) };
    }
    const response = new Response(answer.response.body, answer.response);
    const { status, headers } = response;
    if (status === 405) headers.set('allow', route === '/mcp' ? 'POST' : 'GET, HEAD');
    if (status === 429) headers.set('retry-after', '60');
    if (route.startsWith('/v1/')) headers.set('access-control-allow-origin', '*');
    // Without must-revalidate Cloudflare keeps serving an old answer for as long as
    // the database is down, and a corrected vote would stay wrong with it.
    headers.set('cache-control', status === 200 && route !== '/mcp' ? 'public, max-age=300, must-revalidate' : 'no-store');
    // The only line written. Never add the question, the id, the address or the URL.
    console.log({ route, status, ms: Date.now() - started, results: answer.results ?? 0 });
    return response;
  },
} satisfies ExportedHandler<Env>;

function routeOf(path: string): string {
  if (path.startsWith(DECISIONS)) return '/v1/decisions';
  return ['/', '/mcp', '/robots.txt', '/v1/search'].includes(path) ? path : 'other';
}

async function web(request: Request, url: URL, route: string, env: Env): Promise<Answer> {
  if (route === 'other') {
    throw new Problem(404, 'There is nothing at this address. Try /v1/search?q=your+question, or see the home page at /.');
  }
  if (Number(request.headers.get('content-length')) > LARGEST_BODY) throw new Problem(413, TOO_LARGE);
  if (request.method !== 'GET' && request.method !== 'HEAD') throw new Problem(405, 'Send a GET request.');
  if (route === '/') return { response: new Response(homePage(publicOrigin(url)), { headers: { 'content-type': 'text/html; charset=utf-8' } }) };
  if (route === '/robots.txt') return { response: new Response(ROBOTS) };

  if (!(await withinLimits(request, env))) throw new Problem(429, TOO_MANY);
  if (route === '/v1/search') {
    // AI apps add utm_ names to the links they show.
    const sent = [...url.searchParams].filter(([name]) => !name.startsWith('utm_'));
    if (new Set(sent.map(([name]) => name)).size < sent.length) throw new Problem(400, 'Send each name once.');
    const { limit, ...search } = check(webSearchInput, Object.fromEntries(sent));
    const { results, ...rest } = await findDecisions(env.DATABASE_URL, search, limit);
    return { response: Response.json({ decisions: results, ...rest, known_gaps: KNOWN_GAPS }), results: results.length };
  }
  const { id } = check(decisionInput, { id: decoded(url.pathname.slice(DECISIONS.length)) });
  const { decision, about } = await getDecision(env.DATABASE_URL, id);
  return { response: Response.json({ ...decision, ...freshness(about) }), results: 1 };
}

async function mcp(request: Request, url: URL, env: Env): Promise<Answer> {
  const refused = originValidationResponse(request, [url.hostname]);
  if (refused) return { response: refused };
  if (request.method !== 'POST') return { response: mcpError(405, -32000, 'Send a POST request.') };
  const body = await readRequestBody(request, LARGEST_BODY);
  if (body.tooLarge) return { response: mcpError(413, -32000, TOO_LARGE) };
  let message: unknown;
  try {
    message = JSON.parse(body.text);
  } catch {
    return { response: mcpError(400, -32700, 'Send the request as JSON.') };
  }
  // MCP dropped batches in its 2025-06-18 revision. One would count as a single
  // request against the limits, however many calls it held.
  if (Array.isArray(message)) return { response: mcpError(400, -32600, ONE_MESSAGE) };
  if (!(await withinLimits(request, env))) return { response: mcpError(429, -32000, TOO_MANY) };
  let results = 0;
  const response = await serveMcp(request, message, {
    database: env.DATABASE_URL,
    origin: publicOrigin(url),
    counted: (found) => (results += found),
  });
  return { response, results };
}

// The start of every address the answers give. A page made for one request can be
// cached and served to others, so it takes the host name and never the scheme or
// the port. Only this machine keeps those.
function publicOrigin(url: URL): string {
  return THIS_MACHINE.includes(url.hostname) ? url.origin : `https://${url.hostname}`;
}

// The address first, so that one busy address does not use up everyone's share.
async function withinLimits(request: Request, env: Env): Promise<boolean> {
  const key = networkOf(request.headers.get('cf-connecting-ip') ?? 'unknown');
  if (!(await env.PER_ADDRESS.limit({ key })).success) return false;
  return (await env.OVERALL.limit({ key: 'everyone' })).success;
}

// One customer usually holds a whole IPv6 /64, the first four groups, so all of
// it shares one limit. An IPv4 address stands alone, also when written as IPv6.
function networkOf(address: string): string {
  if (!address.includes(':')) return address;
  // URL writes every form of an address one way: lower case, no leading zeros,
  // an IPv4 part as two groups, and the longest run of zeros as "::".
  const [start = '', end = ''] = new URL(`http://[${address}]`).hostname.slice(1, -1).split('::');
  const [first, last] = [start, end].map((part) => part.split(':').filter(Boolean)) as [string[], string[]];
  const groups = [...first, ...Array<string>(8 - first.length - last.length).fill('0'), ...last];
  const network = groups.slice(0, 4).join(':');
  if (network !== '0:0:0:0' || groups[4] !== '0' || groups[5] !== 'ffff') return network;
  return groups
    .slice(6)
    .map((group) => parseInt(group, 16))
    .flatMap((group) => [group >> 8, group & 255])
    .join('.');
}

function check<Schema extends z.ZodType>(schema: Schema, input: unknown): z.output<Schema> {
  const checked = schema.safeParse(input);
  if (checked.success) return checked.data;
  // A problem with the names themselves has no path.
  const problems = checked.error.issues.map(({ path, message }) => (path.length ? `${String(path[0])}: ${message}` : message));
  throw new Problem(400, `${problems.join('. ')}.`);
}

function decoded(text: string): string | undefined {
  try {
    return decodeURIComponent(text);
  } catch {
    return undefined;
  }
}
