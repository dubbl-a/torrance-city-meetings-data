# Changelog

Notable changes to this dataset and its documentation. Dates are the date of
publication.

## 2027-01-01

### Changed

- This repository is no longer actively maintained. The README says so at the top and
  points to [torrancewatch.org](https://torrancewatch.org) for updates.

### Added

- The meeting of 2025-02-11, from its approved minutes: the city has no recording
  of it.
- 12 earlier meetings. The record now starts on 2022-01-11 instead of 2022-06-14:
  147 meetings, 1,694 motions and 11,736 vote rows, 11,611 of them with a published
  value. The votes of 2022-01-11 are blank, because its approved minutes could not
  be found online.
- `no_vote_taken` in `motions.vote_gap_reason`, for a motion that was never voted
  on. It has no vote rows, and none are missing.

### Corrected

- The README listed 2024-04-12, 2024-05-02 and 2024-10-10 as missing meetings. The
  council did not meet on those dates.

## 2026-12-30

### Added

- The shared login can search the decisions by subject, with
  `search.find_decisions` and `search.get_decision`. `queries/search-decisions.sql`
  shows how.

### Corrected

- `schema.sql` is the layout the `meetings` schema has today. The copy here was
  older than the permanent ids, `member_id` and the comments that explain each
  column. It also stopped with an error on an ordinary Postgres server, because
  its last lines set up the shared login. Those lines are gone. The search
  functions are not in it: they are only in the live database.

## 2026-12-29, fifth publish

### Corrected

- The recess vote of 2026-07-14 was stored under the old council, although the new
  one had just been sworn in. It now has the six members in office at the time.
  Mayor Chen and Councilmembers Kaji and Mattucci no longer have a row on it.
- Seven notes rest on a recording or on minutes that
  `record_conflict_artifact_ids` did not list. It lists them now.

### Added

- `record_conflict_note` on that vote, whose minutes print 7-0, and on two votes of
  2022-08-31 (items 5D and 6A). Councilmember Lewis had just been sworn in, and
  neither the minutes nor the recording says whether Councilmember Lewis voted.

That makes 10,525 vote rows, 10,498 of them with a published value.

## 2026-12-29, fourth publish

### Added

- 270 blank votes are filled, on 39 motions from 2022 to 2026. They were read one
  at a time from the City Clerk's announcement in the recording, or from the
  approved minutes. They include all 14 motions of 2022-09-13 that were blank,
  three of them divided: items 6F and 9F and a motion on the rent ordinance under
  item 10A.
- Six absences that had no row: 2025-06-17 item 9B, 2026-11-03 item 10A,
  2026-11-17 items 8E and 9A, 2026-12-08 item 5 and 2026-12-15 item 10A.
- `vote_clip_<id>` rows in `artifacts`: one to two minutes of sound around a vote,
  cited where the meeting has no transcript here. `v_vote_sources` links the
  recording for them.
- `record_conflict_note` on six of the 39, where the approved minutes print a count
  that does not fit the members they name.

That makes 10,499 vote rows with a published value and 27 without.

## 2026-12-29, third publish

### Corrected

- Nine motions the city's video index left out are now here with their votes,
  read from the approved minutes: 2023-04-11 item 9F, 2023-04-25 items 8A and 8G,
  four on 2023-12-19 item 9B, and 2024-07-02 items 8C and 8F.
- Two votes had been stored twice, 2025-05-06 item 10C and 2026-06-09 item 6D. The
  copies, motions 6812 and 7693, are gone.
- Three motions sat under the wrong item: 2025-05-06 item 10C, the adjournment of
  2025-11-04 (item 14) and 2026-06-09 item 6D.
- 14 blank votes are filled, on 2025-05-06 item 10C and 2026-06-09 item 6C.
  Councilmember Gerson now has a row, absent, on two votes of 2026-12-15 that
  lacked one, items 8E and 14.
- The motion on 2022-08-31 item 5B now carries what the council voted on, which was
  to reconsider item 5A.

That makes 10,223 vote rows with a published value and 297 without.

### Added

- `record_conflict_note` on 31 more motions, mostly where the video index and the
  approved minutes name a different mover or seconder.

### Updated

- `vote_gap_detail` is now one fixed sentence for each reason. It used to carry a
  program's own note, which could be wrong about what a city document says.
- 58 votes now cite the minutes in place of another record. Their values are
  unchanged.

## 2026-12-29, second publish

### Added

- `permanent_id` on every meeting that has taken place and on its agenda items,
  such as `torrance-ca/city-council/2026-07-21/8a`. Save and cite this id. The
  numeric ids can change in any publish.
- `member_id` on `members`, `seats` and `votes`, such as `sharon-kalani`, and
  `moved_by_member_id` and `seconded_by_member_id` on `motions`.
- The table `id_redirects`, which says where a permanent id went if its item was
  merged or withdrawn. It is empty today.
- `bodies.ocd_division_id`, the place the council governs.
- `member_id`, `meeting_permanent_id` and `item_permanent_id` at the end of the
  view `v_votes`.

### Updated

- Three `record_conflict_note` texts are reworded. The votes are unchanged.
- The data dictionary now covers every column, and a few sentences that
  overstated how many motions are adjournments are corrected.

### Removed

- Eight entries that were not council meetings: one the city cancelled
  (2024-12-03), six recordings on dates with no council meeting (2024-12-05,
  2024-12-18, 2025-01-07, 2025-02-18, 2025-03-11 and 2025-04-01), and a Civil
  Service Commission meeting (2025-12-08). With them went 36 agenda items, 12
  item identifiers and 9 provenance records. They held no motions and no votes.

## 2026-12-29

### Corrected

- Member names. `members.canonical_name` now holds the name each member uses in
  office, as the City prints it. Nine of the 14 changed, for example "George K
  Chen" to "George K. Chen". A query that filters on an old spelling returns
  nothing until it uses the new one. Joins on `person_id` are unaffected.
- Councilmember Gerson's vote on item 9B of the 2026-02-24 meeting is now
  absent. It had been published as no.

### Added

- 467 vote values that had been blank, and 25 rows for members recorded absent,
  on 77 motions from 2022 through 2026. The automatic reader could not match
  these, so each was read individually from the minutes or from the City Clerk's
  spoken announcement. That makes 10,158 vote rows with a published value and
  311 without.
- `members.name_source_url`, a city document that prints the member's name.
- Vote coverage by year in the README.

### Updated

- The shared login now runs at most 20 queries at once and stops each one after
  30 seconds. The README says how to allow longer.

### Removed

- One provenance record: a posting notice filed as the 2026-12-01 minutes.

## 2026-12-23

### Added

- 39 earlier meetings. The record now starts on 2022-06-14, just before the July
  2022 installation, instead of 2023-08-08: 142 meetings, 1,513 motions and
  10,437 vote rows, of which 9,522 carry a published value.
- 89 more vote values for five meetings from 2026-10-06 through 2026-12-01, read
  from the City Clerk's spoken announcements. That makes 9,611 vote rows with a
  published value and 826 without.
- Motions and votes for four meetings the clerk's index lacks, written from the
  approved minutes and marked `record_source = 'approved_minutes'`.
- `motions.vote_gap_reason` and its detail say why a value is blank, and
  `motions.record_conflict_note` says where the approved minutes disagree with
  another record of the vote.
- `agenda_items` carries what the printed agenda says beside each item, such as
  expenditure, funding source and recommending office.
- `artifacts.derived_from_artifact_id` and `artifacts.produced_by`.

### Corrected

- Votes on 2024-04-09 that had been attached to the wrong motions.

### Updated

- `schema.sql` regenerated. README and data dictionary describe the new columns,
  the overlapping vote-source windows and the current gaps.

## 2026-09-09

### Updated

- A member the Clerk announces as recused or abstaining on a motion whose
  Granicus panel is `partial` is now published from the transcript, citing the
  ASR envelope; three of the seven newest partial panels carry values this way.
  The access route is a repository issue; the website address is no longer
  offered as an alternative.

### Added

- Row-level provenance. `votes.source_artifact_id` names the archived
  document every published vote value was read from, and
  `motions.structure_artifact_id` and `motions.panel_artifact_id` name the
  clerk's index and the vote panel each motion was parsed from. All three
  are foreign keys into `artifacts`, so the tie is a join rather than a
  naming convention. A value with no citation cannot be published.
- `meetings.v_vote_sources`, a second view: every vote row beside the three
  documents behind it, each as a URL and a sha256. `queries/sources-for-a-vote.sql`
  prints them for one member on one date.
- `motions.panel_status` (`complete`, `partial`, `none`). Granicus's vote-panel
  page crashes on any panel carrying a recusal or abstention and returns the
  rows it had rendered under an HTTP 500; those rows are now archived, with
  their real status, and published, and the motion says the member set is
  incomplete. 21 motions across the window are `partial`.

### Updated

- 693 more vote rows carry a published value (4,743 of 6,206, up from 4,064 of
  6,050). Nine approved-minutes documents that are image-only scans are now
  read by OCR behind the same reconciliation gate, which is most of the gain
  for 2025; the partial panels above add member rows on 21 motions; and one
  clerk spelling ("Martucci" for Councilmember Mattucci, 2025-03-25) is
  repaired by an exact, curated table rather than a fuzzy match.
- The 89 vote rows on 2026-08-25 and 2026-09-01 that had no `person_id`, and
  the District 4 seat that was missing from `seats`, are fixed. A check on the
  maintainer's side now refuses to publish an unresolved panel row.
- README and data dictionary describe the two views, the source-kind
  mapping, `panel_status`, and the ten placeholder meeting rows.

## 2026-09-08

### Added

- Initial publication. The Torrance City Council decision record is readable as
  a Postgres dataset on Neon, covering 102 meetings from 2023-08-08 through
  2026-09-01: 2,688 agenda items, 904 motions, 6,050 per-member vote rows, 230
  item identifiers, 11 members, 12 seats and 1,190 provenance records.
- 4,064 of the 6,050 vote rows carry a published vote value, recovered from
  PrimeGov action minutes for 2023 and 2024, Laserfiche approved minutes for
  2025 and 2026, and the City Clerk's spoken announcement from 2026-07-14
  onward. The remaining 1,986 are rows where the member was recorded and no
  source published a value.
- This repository: `README.md`, `DATA-DICTIONARY.md`, `schema.sql` and eight
  worked queries in `queries/`.
