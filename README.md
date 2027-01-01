# Torrance City Council decisions, as a database

> **This repository is not actively maintained, as of 2027-01-01.** Its text, counts
> and code stay as they were on that date. For updates, see
> [torrancewatch.org](https://torrancewatch.org). You can still open an issue, but a
> reply may be slow or may not come.

This repository is the documentation home for a read-only Postgres dataset of
what the Torrance City Council decided: its meetings, the agenda items it took
up, the motions made on them, and how each member was recorded voting. The data
is built from the City Clerk's own published record and is hosted on Neon, so
you query it with any standard Postgres client rather than downloading a file.
Nothing here is an interpretation of the record. Every row traces back to a
document the city published, and the columns that say how sure we are about a
value are part of the data rather than a footnote to it. It is maintained by
[Torrance Watch](https://torrancewatch.org), a nonpartisan civic reference for
the City of Torrance, and the underlying material is public record.

## What is in it

Eleven tables and two views, all in the `meetings` schema.

- `bodies`: the city bodies covered. One row today, the City Council.
- `meetings`: one row per meeting, with its date, kind, and video link.
- `agenda_items`: the clerk's agenda, in order, nested into chapters.
- `item_identifiers`: ordinance, resolution, case, RFP, parcel and address numbers
  read from the agenda, so they can be looked up exactly.
- `motions`: what was moved, by whom, seconded by whom, and the outcome, plus
  the archived index and vote panel it was read from.
- `votes`: one row per member per motion, with the vote value where a source
  published one, and the archived document that value was read from.
- `members`: who the clerk's labels resolve to, under the name used in office.
- `seats`: who held which seat, between which dates, and on what authority.
- `artifacts`: the provenance ledger. One row per source document fetched, with
  its URL, its sha256 and when it was retrieved.
- `publish_runs`: one row per publish, so you can see how fresh your copy is.
- `id_redirects`: where a permanent id went, when its item was merged or withdrawn.
- `v_votes`: the view that joins a vote to its motion, agenda item and meeting.
- `v_vote_sources`: the same vote row beside the three documents behind it,
  each as a URL and a sha256.

## What is not in it

No transcripts and no speech of any kind. No speaker attribution. No contact
details, no email addresses, no addresses of private individuals, and no voter
records. Members appear as a name, the city document it was read from and an id,
and nothing else, because knowing that "Councilmember Sheikh" and `asam-sheikh`
are the same person is all a reader of a voting record needs. Residents who
spoke at a meeting do not appear here at all.

## Coverage and freshness

147 meetings, from 2022-01-11 through 2026-12-15. Within that window: 5,822
agenda items, 1,694 motions, 11,736 vote rows, 1,192 item identifiers, 14
members, 16 seats and 2,643 provenance records. Of the 11,736 vote rows, 11,611
carry a published vote value and 125 do not. Counts are as of 2027-01-01.

91 of the blanks are the whole meeting of 2022-01-11, whose approved minutes could
not be found online. The other 34 sit on five motions: 2022-01-25 item 9I (its minutes
print "6-0" and name a no vote), 2022-07-12 item 6E, 2023-01-20 item 6A, 2025-05-20
item 1 and the first vote on 2026-12-15 item 8E. The minutes of 2022-07-12 print 7-0
for a vote taken right after a new council was sworn in, when six members were in
office. That vote's rows list the old council, as the city's vote page does.

The database can be newer than the counts on this page. To see when your copy was
last written and what landed in it, read `meetings.publish_runs`, which has one
row per applied run with a per-table JSON breakdown of source, upserted and
pruned row counts. `queries/freshness.sql` prints it.

## Where the data comes from

Three city sources, all of them documents the city published itself.

- The City Clerk's Granicus archive: the meeting index and the vote panels. This
  is where meetings, agenda items, motions and the list of who was recorded on
  each vote come from.
- PrimeGov: the city's current agenda system. Meeting clock times, agenda
  packets, and the ACTION Minutes for October 2022 through 2024.
- Laserfiche: the City Clerk's repository of approved minutes, 2022 onward.

Every document fetched is archived and recorded in `meetings.artifacts` with its
source URL and a sha256 of the bytes, so any row in this dataset can be traced
to the exact file it was read from.

### The three vote sources

Granicus publishes who was on each vote panel and leaves the aye/no column
blank. Where a vote value exists, it was recovered from one of three records,
and `vote_value_source` says which. The windows overlap, so one meeting can draw
on more than one record, but each value names the single record it came from.

| Source | Window | What it is |
| --- | --- | --- |
| `action_minutes` | 2022-10-11 to 2024-11-19 | PrimeGov ACTION Minutes, which describe themselves as provisional on their own first page |
| `approved_minutes` | 2022-01-25 onward | Minutes ratified by the City Clerk and Mayor, from Laserfiche |
| `transcript` | 2022-06-14 onward | The City Clerk's spoken announcement of the result, from a transcript of the meeting or a short clip of its recording |
| none | all windows | The member was recorded and no value could be published. `motions.vote_gap_reason` gives the reason where one is recorded |

A value is written automatically only when the announced or minuted outcome
matches the clerk's own index, every name resolves, every named member is on
that motion's own panel, and any stated tally fits the attendance the same
document states. The one exception is a `partial` panel, where the member the
Clerk announces as recused or abstaining is the missing row. Where those do not
reconcile, the value stays blank until the source is read case by case.

## Getting access

The dataset is read-only and the connection string is handed out on request.
Open an issue on this repository and say briefly what you plan to do with it.
There is no fee. The password is not printed here because shared passwords get
abused, not because the data is restricted.

The role is `meetings_reader`. It can read the `meetings` schema and run the two
search functions in the `search` schema (`queries/search-decisions.sql` shows
how), and it cannot write. Everyone shares this login, so at most 20 queries run
at once and each one stops after 30 seconds. To allow longer, open a transaction
with `SET LOCAL statement_timeout = '2min';` and run the query inside it.

## Connecting

Command line, with psql:

```bash
psql "postgresql://meetings_reader:PASSWORD@ep-little-sun-ar2eiumm-pooler.c-4.us-west-2.aws.neon.tech/neondb?sslmode=require"
```

In DBeaver, TablePlus or pgAdmin, choose PostgreSQL and enter the same host, user
and password, with port 5432, database `neondb` and SSL mode `require`.

Python, with psycopg:

```python
import os, psycopg

with psycopg.connect(os.environ["MEETINGS_URL"]) as conn:
    for row in conn.execute("SELECT meeting_date, title FROM meetings.meetings ORDER BY meeting_date DESC LIMIT 5"):
        print(row)
```

R, with DBI and RPostgres:

```r
library(DBI)
con <- dbConnect(RPostgres::Postgres(), 
                 host = "ep-little-sun-ar2eiumm-pooler.c-4.us-west-2.aws.neon.tech",
                 dbname = "neondb", user = "meetings_reader",
                 password = Sys.getenv("MEETINGS_PASSWORD"), sslmode = "require")
dbGetQuery(con, "SELECT count(*) FROM meetings.motions")
```

## Ids to save and cite

Save `permanent_id` and `member_id`, never the numeric ids. A permanent id names
one meeting that has taken place, such as `torrance-ca/city-council/2026-07-21`,
or one of its agenda items, such as `torrance-ca/city-council/2026-07-21/8a`. It
never moves to anything else, even if the item is renumbered. Copy ids, do not
build them: some have a suffix. `id_redirects` lists items merged or withdrawn.

The numeric ids only join the tables to each other, and any of them can change in
the next publish. Motions and votes have no permanent id: cite the agenda item.

## Schema overview

`schema.sql` creates the `meetings` tables and views. The search functions are
only in the live database. `DATA-DICTIONARY.md` explains every field.

| Table | Primary key | Points at |
| --- | --- | --- |
| `bodies` | `body_slug` | nothing |
| `members` | `person_id` | nothing |
| `meetings` | `meeting_id` | `bodies` |
| `agenda_items` | `agenda_item_id` | `meetings` |
| `item_identifiers` | `identifier_id` | `agenda_items` |
| `motions` | `motion_id` | `meetings`, `agenda_items`, `members`, `artifacts` |
| `votes` | `vote_id` | `motions`, `members`, `artifacts` |
| `seats` | `person_id` plus `body_slug`, `role`, `valid_from` | `members`, `bodies` |
| `artifacts` | `artifact_id` | `meetings` |
| `publish_runs` | `run_id` | nothing |
| `id_redirects` | `old_id` | nothing |

The chain from a vote back to its context is
vote to motion to agenda item to meeting to body, and separately vote to member.
`meetings.v_votes` walks all of it for you with LEFT joins, which matters: a
motion the clerk filed under no agenda item is real, and an inner join would
drop exactly the rows worth checking on. `meetings.v_vote_sources` walks the
other direction, from a vote row to the documents it rests on: the one its
value was read from, the vote panel its member list came from, and the index
its motion was parsed from. `queries/sources-for-a-vote.sql` prints them for
one member on one date.

## Example queries

Ten more are in `queries/`, each with a header saying what it answers and
where it can mislead you. Three to start with.

Every recorded vote at one meeting:

```sql
SELECT item_number, canonical_name, coalesce(vote_value, '(blank)') AS vote,
       vote_value_source, outcome
  FROM meetings.v_votes
 WHERE meeting_date = DATE '2026-07-21'
 ORDER BY item_number, canonical_name;
```

The motions that did not pass:

```sql
SELECT m.meeting_date, ai.item_number, mo.motion_text
  FROM meetings.motions mo
  JOIN meetings.meetings m      ON m.meeting_id = mo.meeting_id
  LEFT JOIN meetings.agenda_items ai ON ai.agenda_item_id = mo.agenda_item_id
 WHERE mo.outcome = 'declined'
 ORDER BY m.meeting_date DESC;
```

Substantive motions per year, which is the count worth publishing:

```sql
SELECT extract(year FROM m.meeting_date)::int AS year,
       count(*) FILTER (WHERE mo.motion_class = 'substantive') AS substantive,
       count(*) FILTER (WHERE mo.motion_class = 'procedural')  AS procedural,
       count(*) AS all_motions
  FROM meetings.motions mo
  JOIN meetings.meetings m ON m.meeting_id = mo.meeting_id
 GROUP BY 1 ORDER BY 1;
```

## How to read the votes correctly

Five things will give you a wrong answer if you skip them.

**A blank `vote_value` is not a no, and not an absence.** NULL in `vote_value`
means this dataset has no value for that member on that motion. `absent` is a
different thing: it is a published value, stating that the member was not there.
Never count NULL rows into an aye total, and state your denominator as rows with
a published value.

**`vote_value_source` is not decoration.** A value from `approved_minutes` was
ratified by the Clerk and Mayor. A value from `action_minutes` came from a
document that calls itself provisional. A value from `transcript` is what the
clerk announced, as heard in the recording, and some of those meetings have no
minutes here to compare it with. They are all usable and they are not equally
settled, so carry the column through into anything you publish.

**A raw motion count is misleading.** Roughly a third of motions are
procedural: adjourn, waive further reading, accept and file, close the public
hearing. An unfiltered tally mixes these with decisions. Filter on
`motion_class`, and say which filter you used. A further 134 motions have no verb
the parser recognized, mostly because the clerk typed the staff recommendation
where the verb goes; those are NULL, so say how your denominator treats them.

**`panel_status` says whether the member list is whole.** Granicus's vote-panel
page crashes on the row of any member who recused or abstained and returns the
rows it had rendered under an HTTP 500. Those rows are published and the motion
carries `panel_status = 'partial'`, citing a ledger row whose `http_status` is
500. The missing member is never inferred: on a transcribed meeting the Clerk's
announcement supplies the row (`vote_value_source = 'transcript'`); otherwise the
minutes name them later and until then a partial-panel denominator is one member
short. `none` means no panel was served.

**`member_name` is the clerk's label at that meeting, not a person.** It is the
identity of the panel row, and it changes when the office changes: the same
person appears as "Councilmember Kalani" before the July 2026 installation and
"Mayor Kalani" after. Join through `member_id` to `members.canonical_name` when
you want the person across time, and use `member_name` when you want what the
clerk wrote that night.

## Known gaps

No council meeting is known to be missing. The city's recording index, which the
list of meetings is built from, has no entry for 2025-02-11, so that meeting has no
recording here and its motions and votes come from the approved minutes.

For six others (2022-03-15, 2022-04-01, 2022-07-26, 2023-04-25, 2024-07-02 and
2024-07-30) the index has no agenda, so theirs come from the approved minutes too,
as do five motions the index left out, one on 2023-04-11 and four on 2023-12-19.
All are marked `record_source = 'approved_minutes'`.

Vote values lag the meeting. Minutes are ratified weeks later, so recent
meetings arrive with `vote_value` blank and fill in on a later publish.

45 motions have a partial vote panel, for the reason given above. None of them has
a blank value today. Another 94 have no panel. `motions.panel_status` marks each.

On 52 motions the city's records differ, most often on who moved or seconded, or
one does not add up. `motions.record_conflict_note` says what each states.
Nobody has compared every vote in the approved minutes with this data. A vote can
be missing, as some taken in closed session are (2023-10-24 is one), under the
wrong item, or here twice, so check one that matters against the city's minutes.
Two rounds of voting between nominees (2022-08-31, item 5A) are not here, because
each member named a person instead of voting aye or no.

Coverage is the City Council only. Commissions and committees are planned, which
is why `bodies` holds a single row. Where two council recordings share a date and
a meeting kind, only one is ingested today.

## License

The documentation, the schema file and the queries in this repository are
licensed CC BY 4.0. See `LICENSE`. The underlying records are public record and
carry no copyright claim from this project. If you use the data, a link back to
[torrancewatch.org](https://torrancewatch.org) is appreciated and not required.

## Reporting a data error

If a row disagrees with the city's own document, that is a bug. Open an issue
using the data error template, which asks for the meeting date, the item number,
what the source says, what the table says, and a link to the source.

## Contributing

Pull requests may not be reviewed. `schema.sql` is generated, and you can ignore
`CLAUDE.md`, `house.json`, `.house/`, `.claude/` and `scripts/house/`.
