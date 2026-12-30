// Times a running copy of the service: 100 searches, then the first result of 20
// of them in full. It takes about a minute, because one address may send 120
// requests a minute.
//
//   npm run time -- https://the-address
//
// It stops at the first request that fails. It also fails if fewer than 95 of the
// 100 searches come back within half a second, or if any of them came from the
// cache, which would time the cache and not the service.

const TARGET_MS = 500;
const NEEDED = 95;
const FETCHES = 20;
const GAP_MS = 550;
const GIVE_UP_MS = 15_000;

const TOPICS = `airport noise|airport landing fees|leaded aviation fuel|flight training schools|airport hangar leases
pickleball courts|dog park|swimming pool repairs|sports field lighting|youth sports fees
street resurfacing|sidewalk repair|pothole repairs|traffic signals|speed limits
crosswalk safety|bicycle lanes|parking permits|street sweeping|truck routes
water rates|sewer rates|water conservation|recycled water|storm drains
trash collection contract|organic waste|refuse rates|electric vehicle chargers|solar panels
annual budget|mid-year budget review|sales tax|utility users tax|business license tax
pension obligation bonds|investment policy|financial audit|treasurer report|fee schedule
police officers hiring|police radios|license plate readers|body worn cameras|drone program
fire engine purchase|fire station|paramedic services|emergency preparedness|fireworks
housing element|accessory dwelling units|affordable housing|homeless shelter|short-term rentals
zoning code amendment|conditional use permit|planning commission appeal|general plan|building permit fees
library books|library roof|cultural arts center|art museum|farmers market
bus purchase|transit center|metro rail extension|dial-a-ride|fuel contract
city attorney contract|city manager employment agreement|labor agreement|minimum wage|salary schedule
commission appointments|council travel expenses|election code|campaign contributions|term limits
cannabis|tobacco retailers|massage businesses|leaf blowers|noise ordinance
street trees|landscape maintenance|graffiti removal|janitorial services|security guards
computer servers|software license|phone system|cybersecurity|website redesign
historic preservation|sister city|proclamation|grant application|legal settlement`.split(/[|\n]/);

const base = process.argv[2]?.replace(/\/$/, '');
if (!base) {
  console.error('Give the address of the service: npm run time -- https://the-address');
  process.exit(2);
}

type Answer = { ms: number; cached: boolean; body: { decisions?: { id: string }[] } };

async function ask(path: string): Promise<Answer> {
  const start = performance.now();
  try {
    const response = await fetch(base + path, { signal: AbortSignal.timeout(GIVE_UP_MS) });
    const text = await response.text();
    const ms = performance.now() - start;
    if (response.status !== 200) throw new Error(`${response.status} ${text.slice(0, 120)}`);
    return { ms, cached: response.headers.get('cf-cache-status') === 'HIT', body: JSON.parse(text) };
  } catch (error) {
    console.error(`FAILED ${path} after ${Math.round(performance.now() - start)} ms: ${error}`);
    process.exit(1);
  }
}

/** One request every GAP_MS, or at once if the last one took longer. */
async function askAll(paths: string[]): Promise<Answer[]> {
  const answers: Answer[] = [];
  for (const path of paths) {
    const next = performance.now() + GAP_MS;
    answers.push(await ask(path));
    await new Promise((done) => setTimeout(done, Math.max(0, next - performance.now())));
  }
  return answers;
}

function report(name: string, answers: Answer[]) {
  const times = answers.map((a) => a.ms).sort((a, b) => a - b);
  const at = (share: number) => `${Math.round(times[Math.ceil(share * times.length) - 1] ?? NaN)} ms`;
  console.log(`${name}: ${answers.length} sent, half within ${at(0.5)}, 95 in 100 within ${at(0.95)}, slowest ${at(1)}`);
}

export {}; // a module, so that it can await here
const first = await ask('/v1/search?q=city+council');
console.log(`first request: ${Math.round(first.ms)} ms (it also wakes the database if nobody has asked for five minutes)`);

const searches = await askAll(TOPICS.map((topic) => `/v1/search?${new URLSearchParams({ q: topic })}`));
const ids = searches.flatMap((a) => a.body.decisions?.[0]?.id ?? []).slice(0, FETCHES);
const fetches = await askAll(ids.map((id) => `/v1/decisions/${id}`));

report('search', searches);
report('fetch', fetches);
const empty = TOPICS.filter((_, i) => searches[i]?.body.decisions?.length === 0);
if (empty.length) console.log(`nothing found for: ${empty.join(', ')}`);

const fast = searches.filter((a) => a.ms <= TARGET_MS).length;
const cached = searches.filter((a) => a.cached).length;
const problems = [
  cached && `${cached} searches came from the cache; wait five minutes and run this again`,
  fast < NEEDED && `${fast} of ${searches.length} searches came back within ${TARGET_MS} ms, and ${NEEDED} must`,
  ids.length < FETCHES && `only ${ids.length} searches found a decision, and ${FETCHES} are needed to time fetching one`,
].filter(Boolean);
console.log(problems.length ? `FAILED: ${problems.join('; ')}` : `passed: ${fast} of ${searches.length} searches within ${TARGET_MS} ms`);
if (problems.length) process.exit(1);
