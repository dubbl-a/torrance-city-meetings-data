import { KNOWN_GAPS } from './decisions.ts';

const REPOSITORY = 'https://github.com/dubbl-a/torrance-city-meetings-data';

// Crawlers may read the home page only. Every other address asks the database,
// and a crawler would keep it awake.
export const ROBOTS = 'User-agent: *\nAllow: /$\nDisallow: /\n';

export function homePage(origin: string): string {
  const search = `${origin}/v1/search?q=pickleball&key_words=pickleball+courts+parks+recreation+facilities`;
  const decision = `${origin}/v1/decisions/torrance-ca/city-council/2024-09-24/9a`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Torrance City Council decisions</title>
<style>
body { font: 1.0625rem/1.55 system-ui, sans-serif; max-width: 42rem; margin: 2rem auto; padding: 0 1rem; }
code { overflow-wrap: anywhere; }
</style>
</head>
<body>
<h1>Torrance City Council decisions</h1>
<p>Search what the City Council of Torrance, California decided from January 2022 on: agenda items, motions, and how each member voted. It is free and needs no account. It returns records and does not write answers.</p>
<p>Most votes were read from the city's minutes. Some, mostly recent, were read from a machine transcript of the clerk's announcement on the recording, which can be wrong. Each decision names the source of every vote.</p>

<h2>Connect an AI app</h2>
<p>Give the app this address:</p>
<p><code>${origin}/mcp</code></p>
<ul>
<li><strong>Claude:</strong> under Connectors, choose Add custom connector, paste the address, and choose No sign-in if it asks.</li>
<li><strong>ChatGPT:</strong> under Plugins, choose Add custom MCP server, paste the address, and choose no authentication.</li>
<li><strong>Codex:</strong> run <code>codex mcp add torrance-council --url ${origin}/mcp</code></li>
</ul>
<p>Then ask a question, such as "What has the Torrance council decided about pickleball?"</p>

<h2>Use it from a program</h2>
<p>Both addresses return JSON.</p>
<p>Have your program send a <code>User-Agent</code> header with its own name, because Python's built-in one is blocked with error 1010 before the request gets here.</p>
<ul>
<li>Search: <a href="${search.replaceAll('&', '&amp;')}"><code>${search.replaceAll('&', '&amp;')}</code></a></li>
<li>One decision: <a href="${decision}"><code>${decision}</code></a></li>
</ul>
<p>Search also takes <code>since</code> and <code>until</code> (YYYY-MM-DD) and <code>limit</code> (1 to 25). It returns the closest matches there are, so when the record has nothing on a subject, all of them are about something else.</p>

<h2>What the record does not cover</h2>
<ul>
<li>What else was said at a meeting.</li>
<li>City commissions and committees.</li>
<li>Anything before January 2022.</li>
<li>Some votes. A blank vote is not a no or an absence. It means this record has no value for that member. The city's minutes may still say how that member voted. Votes from recent meetings are often filled in weeks later.</li>
</ul>
<p>The <a href="${KNOWN_GAPS}">known gaps</a> are listed with the data.</p>

<h2>Report a mistake</h2>
<p>If something here disagrees with the city's own document, <a href="${REPOSITORY}/issues">open an issue</a> with the meeting date, the item number and a link to the document.</p>
</body>
</html>
`;
}
