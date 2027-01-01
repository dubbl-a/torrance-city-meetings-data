# torrance-city-meetings-data

## What this is

The public documentation home for a read-only Postgres dataset of Torrance City
Council decisions: meetings, agenda items, motions, per-member votes and seats,
hosted on Neon and read by anyone who asks the maintainer for the connection
string. This repository holds documentation, a schema file, example queries and,
in `service/`, the code of a search service. It holds no data.

## Core principle

Readers are not Claude Code users. Everything reader-facing here is
stack-agnostic: plain SQL, standard Postgres clients, ordinary prose. Nothing in
`README.md`, `DATA-DICTIONARY.md`, `queries/` or `CHANGELOG.md` mentions Claude,
house rules, npm scripts or the private repository that generates this content.
The maintainer tooling (`CLAUDE.md`, `house.json`, `.house/`, `.claude/`) is the
only exception, and the README says in one sentence that readers can ignore it.

## Generated content

Everything but the maintainer tooling is written in the private south-bay-data
repository and copied here: change it there first. `schema.sql` is generated there.
It holds the tables and views the publisher applies to the database, without the
login and the search functions, so that it runs in anyone's empty Postgres. Hand
edits to it are not applied to the database and are lost on the next copy. Fix the
publisher, not the file. The row counts in `README.md` and `CHANGELOG.md` are
likewise read off the live database rather than written from memory; re-run the
count before changing one.

## Stack

Markdown, SQL and a GitHub issue template, plus the search service, which has its
own README in `service/`. Outside that folder there is no package manifest, no
build and no test suite, which is why `check:docs` and
`check:house` are not wired as npm scripts here: run `node .house/check.mjs`
directly.

## Domain rules (path-scoped)

Topic-specific rules load only when a matching path is open. Grep
`.claude/rules/` to find one when nothing has loaded.

| File | Loads when working in | Covers |
| --- | --- | --- |
| `.claude/rules/house/docs.md` | `CLAUDE.md`, `README.md`, `CHANGELOG.md`, `DATA-DICTIONARY.md`, `.claude/rules/**` | anchoring claims, file budgets, the docs gate |
| `.claude/rules/house/github.md` | `.github/**`, `.githooks/**` | workflows, issue templates, git hooks, the Actions budget |
| `.claude/rules/house/engineering.md` | `scripts/**`, `service/src/**` | the small amount of vendored tooling and the search service |
| `.claude/rules/house/claude-code.md` | `.claude/**`, `CLAUDE.md` | rule-file conventions |
| `.claude/rules/house/claude-code-sessions.md` | `.claude/**`, `CLAUDE.md` | how sessions and subagents are run |
| `.claude/rules/house/claude-code-hooks.md` | `.claude/settings*.json` | hooks and committed settings |

## Build-time guards

`node .house/check.mjs` is the documentation gate. It resolves every backticked token in
a scanned document against the repository, so a claim about a table, a column or
a query file fails the run on the commit that makes it wrong. Run it before
opening a pull request. CI runs it too, then scans the git history for secrets
with `scripts/house/scan-dist-secrets.mjs`.

## What not to do

- Don't put a password, a connection secret or a Neon account id in this
  repository. The README shows the URL shape with a placeholder and says how to
  ask for the real one.
- Don't hand-edit `schema.sql`.
- Don't use em dashes in body copy. Use commas, parentheses or a sentence break.
- Don't publish a raw motion count, and don't read a NULL `vote_value` as a no
  or an absence. Both caveats are in the README and the data dictionary because
  both produce a confidently wrong number.
- Don't add a query to `queries/` without running it against the live database
  first, and without a header comment saying what it answers and where it
  misleads.
- Don't characterise a member, a vote or a decision. This dataset describes what
  the record says and stops there.

## Contributing workflow

- Branch and open a pull request for every change, even solo work and even a
  one-line fix. Never commit directly to `main` after the initial import.
- Ship the README, CLAUDE.md and changelog edit a change requires in the same
  pull request, not as a follow-up.
- Git state is shared across sessions: check the current branch immediately
  before every commit and push.
- Preview is not applicable here, since nothing renders. Run
  `node .house/check.mjs` instead, and run any query you changed.

## Deviations from house

Five modules are disabled: `data-pipelines`, `database`, `deployment`, `testing`
and `llm-output`. This repository owns no database and has no pipeline and no LLM
output surface. Its one deploy and its one test suite belong to the search
service, and `service/README.md` covers both. Recorded in
`house.json`'s `deviations` array, dated, with the why; `house.json` is the
source of truth and this section mirrors it.

## Who this is for

Anyone who wants to answer a question about what the Torrance City Council
decided and would rather query the record than read a hundred PDFs: residents,
reporters, students, and other civic projects.
