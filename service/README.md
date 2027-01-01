# Search service

One Cloudflare Worker in front of the dataset's two search functions, so that AI
apps and programs can use it without a password. It returns records and never
writes an answer.

**It is not running,** so it has no public address.

| Address | Answer |
| --- | --- |
| `POST /mcp` | MCP, with two tools: `search` and `fetch` |
| `GET /v1/search?q=&key_words=&since=&until=&limit=` | Matching agenda items |
| `GET /v1/decisions/<id>` | One decision in full |
| `GET /` | A page that explains all this |

## Run and test

Needs Node 22.19 or later. This folder is its own npm package, with its own
`tsconfig.json` and tests, so run these from inside it:

```bash
npm ci
npm run typecheck
npm test
npm run dev
```

`npm run dev` reads the secret below from a file named `.dev.vars` in this <!-- docs-drift-ignore: a script in this folder's package.json -->
folder, which git ignores. It has to be a Neon address, because the driver speaks
Neon's HTTP protocol.

The tests use saved answers. To also ask 20 questions of a real Postgres
database that holds the two functions, name it. This needs `psql` on your path:

```bash
TEST_DATABASE_URL=postgresql://search_service@localhost:5432/record npm test
```

## The one secret

DATABASE_URL is the connection string of the login `search_service`, which may run
`search.find_decisions` and `search.get_decision` and read nothing else. Never
commit it.

The first deploy has to bring it. Put one line, `DATABASE_URL=...`, in a file
outside the repository, deploy with it, then delete the file:

```bash
npm run deploy -- --secrets-file /path/outside/the/repository
```

To change it later, use the Worker's settings in the Cloudflare dashboard.

## Deploy

Sign in once with `npx cf auth login`. From the main branch, up to date:

```bash
npm run deploy
```

This runs the type check and the tests first. Merging does not deploy. Afterwards,
open the home page and try both example addresses on it. Then time it:

```bash
npm run time -- https://the-address
```

That sends about 120 requests in a minute. It stops at the first one that fails,
and it fails if fewer than 95 of 100 searches come back within half a second. The
answers stay in the cache for five minutes, so wait that long before running it
again.

## Roll back

In the Cloudflare dashboard, open Workers & Pages, `torrance-council-record`,
Deployments. Open the menu beside the last good version and choose Rollback.

## Limits

| What | Limit |
| --- | --- |
| Requests from one IPv4 address, or one IPv6 /64 network | 120 a minute |
| Requests from everyone | 1,000 a minute |
| Question and key words | 500 characters each |
| Id | 200 characters |
| Results | 10, or up to 25 with `limit` on the web address |
| Request body | 32 KB, and one message per MCP request |
| Waiting for the database | 10 seconds, with one retry if the connection failed |
| Kept by caches | 5 minutes for a successful GET |

Both request limits are approximate, and Cloudflare counts them separately in
each of its locations. So 1,000 a minute is the limit in one location, not
worldwide. AI apps send many people's requests from a few addresses, so don't
lower the first one.

The free plans also have quotas:

- **Cloudflare Workers Free:** 100,000 requests a day, shared by every Worker in
  the account. Answers from the cache count too. Past it, Cloudflare answers with
  Error 1027 until midnight UTC.
- **Neon Free:** 100 CU-hours of compute and 5 GB of public network transfer per
  project per month. When either runs out, Neon suspends the database until the
  next billing period or an upgrade. Search stops, and so do direct logins and
  publishing.

Neon's paid plans can have a spending limit.

The log holds one line per request: route, status, milliseconds and number of
results. It never holds the question, the id or the caller's address.
