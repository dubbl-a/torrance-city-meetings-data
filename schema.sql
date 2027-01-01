
-- The decision record of the City Council of Torrance, California: its tables
-- and views, without their rows. It runs in an empty Postgres (15 or later).
--
-- Store permanent_id (meetings and agenda items) and member_id (members). The
-- number ids that join these tables, such as meeting_id and motion_id, can
-- change each time the data is published.

-- The views are dropped here and created again at the end.
DROP VIEW IF EXISTS meetings.v_vote_sources;
DROP VIEW IF EXISTS meetings.v_votes;

CREATE SCHEMA IF NOT EXISTS meetings;

-- ── bodies: the public bodies whose meetings are here ─────────────────────
-- meetings and seats point at body_slug. granicus_view_id is the body's number
-- on the city's video site and seat_count its number of seats. created_at is
-- record keeping, not a date in the body's history.
CREATE TABLE IF NOT EXISTS meetings.bodies (
  body_slug        text PRIMARY KEY,
  name             text NOT NULL,
  body_kind        text NOT NULL,
  granicus_view_id integer,
  seat_count       integer,
  is_active        boolean NOT NULL DEFAULT true,
  created_at       timestamptz
);
-- The Open Civic Data id of the place the body governs, so a reader can join
-- this record to other civic data.
ALTER TABLE meetings.bodies ADD COLUMN IF NOT EXISTS ocd_division_id text;

-- ── members: the council members the record names ─────────────────────────
-- canonical_name is the name the member uses in office, and name_source_url a
-- city page or document that prints it. clerk_labels is how the city's records
-- name the member, such as "Councilmember Sheikh".
CREATE TABLE IF NOT EXISTS meetings.members (
  person_id      bigint PRIMARY KEY,
  canonical_name text   NOT NULL,
  clerk_labels   text[] NOT NULL DEFAULT '{}'
);
ALTER TABLE meetings.members ADD COLUMN IF NOT EXISTS name_source_url text;
-- The member's permanent id, such as jon-kaji. Store this one. person_id is a
-- number from another system and will be replaced by it.
ALTER TABLE meetings.members ADD COLUMN IF NOT EXISTS member_id text;

-- ── meetings ──────────────────────────────────────────────────────────────
-- meeting_kind is regular, special, adjourned or closed-session-only. A meeting
-- that has not happened yet can be listed, with no motions.
-- started_at is the start time in the city's agenda system, NULL where it gives
-- none. duration_seconds is the length of the recording and video_url links it.
-- closed_session_spans lists [start, end] pairs, in seconds of the recording,
-- for closed sessions. granicus_clip_id and primegov_meeting_id are the city's
-- numbers for the recording and the agenda. created_at and updated_at are
-- record keeping, not dates of the meeting.
CREATE TABLE IF NOT EXISTS meetings.meetings (
  meeting_id           bigint PRIMARY KEY,
  body_slug            text NOT NULL REFERENCES meetings.bodies(body_slug) ON DELETE NO ACTION,
  meeting_kind         text NOT NULL,
  meeting_date         date NOT NULL,
  started_at           timestamptz,
  title                text NOT NULL,
  duration_seconds     integer,
  closed_session_spans jsonb NOT NULL DEFAULT '[]'::jsonb,
  granicus_clip_id     integer,
  primegov_meeting_id  integer,
  video_url            text,
  created_at           timestamptz,
  updated_at           timestamptz
);
-- One entry for each roll call in the city's video index: {timeSeconds,
-- present, absent, excused}. The counts can include people who are not council
-- members, so they are neither votes nor council attendance.
ALTER TABLE meetings.meetings ADD COLUMN IF NOT EXISTS roll_calls jsonb NOT NULL DEFAULT '[]'::jsonb;
-- The id to store. Assigned after the meeting is held and never reused. NULL
-- before that.
ALTER TABLE meetings.meetings ADD COLUMN IF NOT EXISTS permanent_id text;

DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'meetings_body_date_kind_key' AND conrelid = 'meetings.meetings'::regclass) THEN ALTER TABLE meetings.meetings ADD CONSTRAINT meetings_body_date_kind_key UNIQUE (body_slug, meeting_date, meeting_kind) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;
DROP INDEX IF EXISTS meetings.meetings_body_date_kind_uidx;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'meetings_permanent_id_key' AND conrelid = 'meetings.meetings'::regclass) THEN ALTER TABLE meetings.meetings ADD CONSTRAINT meetings_permanent_id_key UNIQUE (permanent_id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;
CREATE INDEX IF NOT EXISTS meetings_body_date_idx
  ON meetings.meetings (body_slug, meeting_date DESC);

-- ── agenda items ──────────────────────────────────────────────────────────
-- item_number is the number the agenda prints, NULL where it prints none. ord
-- orders the items of a meeting. section_title is the heading an item sits
-- under, and section_kind the kind of section, such as consent or hearing.
-- video_offset_seconds and end_offset_seconds are where the item starts and
-- ends in the recording, and granicus_meta_id is its entry in the city's video
-- index. All three are NULL for an item the index does not list.
CREATE TABLE IF NOT EXISTS meetings.agenda_items (
  agenda_item_id       bigint PRIMARY KEY,
  meeting_id           bigint  NOT NULL REFERENCES meetings.meetings(meeting_id) ON DELETE NO ACTION,
  granicus_meta_id     integer NOT NULL,
  ord                  integer NOT NULL,
  item_number          text,
  section_title        text,
  section_kind         text,
  title                text    NOT NULL,
  video_offset_seconds integer,
  -- The item this one sits under, such as the consent calendar. Not a declared
  -- foreign key.
  parent_item_id       bigint,
  -- A topic label from a list this dataset does not include.
  issue_grouping_slug  text
);
ALTER TABLE meetings.agenda_items ADD COLUMN IF NOT EXISTS end_offset_seconds integer;
-- How far under another item this one sits, 0 at the top.
ALTER TABLE meetings.agenda_items ADD COLUMN IF NOT EXISTS depth smallint;
-- True for an item that belongs to a closed session.
ALTER TABLE meetings.agenda_items ADD COLUMN IF NOT EXISTS is_closed_session boolean NOT NULL DEFAULT false;
-- The id to store. It does not change when the number printed on the item does,
-- so join on it and print item_number. NULL until the meeting has been held.
ALTER TABLE meetings.agenda_items ADD COLUMN IF NOT EXISTS permanent_id text;

DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agenda_items_meeting_meta_key' AND conrelid = 'meetings.agenda_items'::regclass) THEN ALTER TABLE meetings.agenda_items ADD CONSTRAINT agenda_items_meeting_meta_key UNIQUE (meeting_id, granicus_meta_id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;
DROP INDEX IF EXISTS meetings.agenda_items_meeting_meta_uidx;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agenda_items_permanent_id_key' AND conrelid = 'meetings.agenda_items'::regclass) THEN ALTER TABLE meetings.agenda_items ADD CONSTRAINT agenda_items_permanent_id_key UNIQUE (permanent_id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;
CREATE INDEX IF NOT EXISTS agenda_items_meeting_ord_idx
  ON meetings.agenda_items (meeting_id, ord);

-- ── item identifiers: numbers and addresses an item cites ─────────────────
-- id_type is such as resolution, ordinance, apn, address, case or rfp.
-- display_value is the wording as printed, and canonical_value the same value
-- in one form for matching. Each appears once per item.
CREATE TABLE IF NOT EXISTS meetings.item_identifiers (
  identifier_id   bigint PRIMARY KEY,
  agenda_item_id  bigint NOT NULL REFERENCES meetings.agenda_items(agenda_item_id) ON DELETE NO ACTION,
  id_type         text   NOT NULL,
  canonical_value text   NOT NULL,
  display_value   text   NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS item_identifiers_key_uidx
  ON meetings.item_identifiers (agenda_item_id, id_type, canonical_value);
CREATE INDEX IF NOT EXISTS item_identifiers_lookup_idx
  ON meetings.item_identifiers (id_type, canonical_value);

-- ── motions ───────────────────────────────────────────────────────────────
-- motion_text is the motion as the city's record words it. outcome is approved,
-- declined, withdrawn, tabled or continued, NULL where none is recorded.
-- motion_verb and motion_class (procedural or substantive) are worked out from
-- motion_text by a program, and are NULL where it recognised no verb.
-- moved_by and seconded_by are the names the city's record gives, and the
-- *_member_id columns say which member each one is. agenda_item_id is NULL for
-- a motion filed under no item. video_offset_seconds is the motion's place in
-- the recording.
CREATE TABLE IF NOT EXISTS meetings.motions (
  motion_id             bigint PRIMARY KEY,
  meeting_id            bigint  NOT NULL REFERENCES meetings.meetings(meeting_id) ON DELETE NO ACTION,
  agenda_item_id        bigint  REFERENCES meetings.agenda_items(agenda_item_id) ON DELETE NO ACTION,
  granicus_meta_id      integer NOT NULL,
  motion_text           text    NOT NULL,
  motion_verb           text,
  motion_class          text,
  moved_by              text,
  moved_by_person_id    bigint  REFERENCES meetings.members(person_id) ON DELETE NO ACTION,
  seconded_by           text,
  seconded_by_person_id bigint  REFERENCES meetings.members(person_id) ON DELETE NO ACTION,
  outcome               text,
  video_offset_seconds  integer
);
-- The video index entry that gives the outcome. granicus_meta_id is the
-- motion's own entry.
ALTER TABLE meetings.motions ADD COLUMN IF NOT EXISTS outcome_meta_id integer;
ALTER TABLE meetings.motions ADD COLUMN IF NOT EXISTS moved_by_member_id text;
ALTER TABLE meetings.motions ADD COLUMN IF NOT EXISTS seconded_by_member_id text;

DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'motions_meeting_meta_key' AND conrelid = 'meetings.motions'::regclass) THEN ALTER TABLE meetings.motions ADD CONSTRAINT motions_meeting_meta_key UNIQUE (meeting_id, granicus_meta_id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;
DROP INDEX IF EXISTS meetings.motions_meeting_meta_uidx;
CREATE INDEX IF NOT EXISTS motions_item_idx
  ON meetings.motions (agenda_item_id) WHERE agenda_item_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS motions_class_idx
  ON meetings.motions (motion_class, motion_verb);

-- ── votes: one row for each member the record names on a motion ───────────
-- vote_value is aye, no, abstain, recused or absent. NULL means this dataset has
-- no value for that member. It is never a no and never an absence, and the
-- city's documents may still say how the member voted.
-- member_name is the member's title and surname, such as "Mayor Chen".
-- vote_value_source says where a value was read:
--   approved_minutes  the City Clerk's minutes, as the City Council approved them
--   action_minutes    the City Clerk's action minutes, provided until then
--   transcript        the Clerk's spoken announcement, read from a machine
--                     transcript of the recording, so it can be wrong
--   granicus_panel    the vote page on the city's video site, if it gives the vote
CREATE TABLE IF NOT EXISTS meetings.votes (
  vote_id           bigint PRIMARY KEY,
  motion_id         bigint NOT NULL REFERENCES meetings.motions(motion_id) ON DELETE NO ACTION,
  member_name       text   NOT NULL,
  vote_value        text,
  vote_value_source text,
  person_id         bigint REFERENCES meetings.members(person_id) ON DELETE NO ACTION
);
ALTER TABLE meetings.votes ADD COLUMN IF NOT EXISTS member_id text;
CREATE UNIQUE INDEX IF NOT EXISTS votes_motion_member_uidx
  ON meetings.votes (motion_id, member_name);
CREATE INDEX IF NOT EXISTS votes_person_idx
  ON meetings.votes (person_id) WHERE person_id IS NOT NULL;

-- ── seats: who held which seat, and when ──────────────────────────────────
-- role is such as councilmember or mayor. valid_from is the day the member took
-- the seat and valid_to the day they left it, when a successor may take it. A
-- NULL valid_from means the member already held the seat when this record
-- begins, and a NULL valid_to that no end is recorded. source_ref cites the
-- council action behind the dates.
CREATE TABLE IF NOT EXISTS meetings.seats (
  person_id    bigint NOT NULL REFERENCES meetings.members(person_id) ON DELETE NO ACTION,
  body_slug    text   REFERENCES meetings.bodies(body_slug) ON DELETE NO ACTION,
  role         text   NOT NULL,
  jurisdiction text,
  valid_from   date,
  valid_to     date,
  source_ref   text
);
ALTER TABLE meetings.seats ADD COLUMN IF NOT EXISTS member_id text;
CREATE UNIQUE INDEX IF NOT EXISTS seats_key_uidx
  ON meetings.seats (person_id, body_slug, role, valid_from) NULLS NOT DISTINCT;

-- ── artifacts: the files used or made in building the record ──────────────
-- City pages and documents, meeting recordings, and files that programs made
-- from them, such as audio, machine transcripts and captions. source_url says
-- where a file is from. One starting local: or youtube: cannot be opened.
-- sha256 and byte_size identify the file, fetched_at is when it was fetched or
-- made, http_status is the server's answer to the fetch, and meeting_id is NULL
-- for a page that covers many meetings.
CREATE TABLE IF NOT EXISTS meetings.artifacts (
  artifact_id   bigint PRIMARY KEY,
  meeting_id    bigint REFERENCES meetings.meetings(meeting_id) ON DELETE NO ACTION,
  artifact_kind text        NOT NULL,
  source_url    text        NOT NULL,
  sha256        text        NOT NULL,
  byte_size     bigint,
  content_type  text,
  http_status   integer,
  fetched_at    timestamptz NOT NULL,
  -- Set when the stored copy of the file was deleted. sha256 still identifies it.
  pruned_at     timestamptz,
  -- The artifact that replaced this one. Not a declared foreign key.
  superseded_by bigint,
  -- The artifact this one was made from. Not a declared foreign key.
  derived_from_artifact_id bigint,
  -- The program and version that made the file, where recorded.
  produced_by   text
);
ALTER TABLE meetings.artifacts ADD COLUMN IF NOT EXISTS pruned_at timestamptz;
ALTER TABLE meetings.artifacts ADD COLUMN IF NOT EXISTS derived_from_artifact_id bigint;
ALTER TABLE meetings.artifacts ADD COLUMN IF NOT EXISTS produced_by text;
CREATE INDEX IF NOT EXISTS artifacts_meeting_idx
  ON meetings.artifacts (meeting_id);
CREATE INDEX IF NOT EXISTS artifacts_current_idx
  ON meetings.artifacts (meeting_id, artifact_kind) WHERE superseded_by IS NULL;

-- ── Where a row was read from ─────────────────────────────────────────────
-- structure_artifact_id is the video index or minutes a motion was read from,
-- panel_artifact_id the city's vote page for it, and source_artifact_id on a
-- vote the file its value was read from. panel_status says how much of the vote
-- page was read: 'complete', 'partial' (the page failed part way, so members may
-- be missing) or 'none' (no vote page, so any member rows come from another
-- source).
ALTER TABLE meetings.motions ADD COLUMN IF NOT EXISTS structure_artifact_id bigint REFERENCES meetings.artifacts(artifact_id) ON DELETE NO ACTION;
ALTER TABLE meetings.motions ADD COLUMN IF NOT EXISTS panel_artifact_id bigint REFERENCES meetings.artifacts(artifact_id) ON DELETE NO ACTION;
ALTER TABLE meetings.motions ADD COLUMN IF NOT EXISTS panel_status text NOT NULL DEFAULT 'none';
ALTER TABLE meetings.votes ADD COLUMN IF NOT EXISTS source_artifact_id bigint REFERENCES meetings.artifacts(artifact_id) ON DELETE NO ACTION;
CREATE INDEX IF NOT EXISTS votes_source_artifact_idx
  ON meetings.votes (source_artifact_id) WHERE source_artifact_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS motions_panel_artifact_idx
  ON meetings.motions (panel_artifact_id) WHERE panel_artifact_id IS NOT NULL;

-- record_source says where a row came from: 'granicus' is the city's video
-- index, 'agenda_pdf' the posted agenda, used for items the index does not list,
-- and 'approved_minutes' the minutes the City Council approved. Only rows from
-- the index have a granicus_meta_id or a place in the recording.
-- An item's source_artifact_id is the file it was read from, where recorded.
ALTER TABLE meetings.agenda_items ALTER COLUMN granicus_meta_id DROP NOT NULL;
ALTER TABLE meetings.motions ALTER COLUMN granicus_meta_id DROP NOT NULL;
ALTER TABLE meetings.agenda_items ADD COLUMN IF NOT EXISTS record_source text NOT NULL DEFAULT 'granicus';
ALTER TABLE meetings.motions ADD COLUMN IF NOT EXISTS record_source text NOT NULL DEFAULT 'granicus';
ALTER TABLE meetings.agenda_items ADD COLUMN IF NOT EXISTS source_artifact_id bigint REFERENCES meetings.artifacts(artifact_id) ON DELETE NO ACTION;

-- ── What the posted agenda prints with an item ────────────────────────────
-- agenda_artifact_id is the agenda and agenda_page the page. Columns ending in
-- _text hold the agenda's own words. The others were read out of the agenda by
-- a program and are NULL where it read nothing:
--   expenditure_amount_cents      NULL is not zero: "Expenditure: None." has no amount
--   expenditure_is_not_to_exceed  true where the program found "Not-to-Exceed",
--                                 so false can mean it was spelled another way
--   appeal_action                 the appeal verb the agenda uses, such as deny or uphold
--   is_sole_source                true where the agenda says sole source; NULL is not a no
--   counterparty_name, counterparty_city_state  the other party the agenda names
--   solicitation_id, ceqa_guideline_section     numbers the agenda cites
ALTER TABLE meetings.agenda_items ADD COLUMN IF NOT EXISTS agenda_artifact_id bigint REFERENCES meetings.artifacts(artifact_id) ON DELETE NO ACTION;
ALTER TABLE meetings.agenda_items ADD COLUMN IF NOT EXISTS agenda_page smallint;
ALTER TABLE meetings.agenda_items ADD COLUMN IF NOT EXISTS expenditure_text text;
ALTER TABLE meetings.agenda_items ADD COLUMN IF NOT EXISTS expenditure_amount_cents bigint;
ALTER TABLE meetings.agenda_items ADD COLUMN IF NOT EXISTS expenditure_is_not_to_exceed boolean;
ALTER TABLE meetings.agenda_items ADD COLUMN IF NOT EXISTS funding_source_text text;
ALTER TABLE meetings.agenda_items ADD COLUMN IF NOT EXISTS recommending_office_text text;
ALTER TABLE meetings.agenda_items ADD COLUMN IF NOT EXISTS initiated_by_text text;
ALTER TABLE meetings.agenda_items ADD COLUMN IF NOT EXISTS appeal_action text;
ALTER TABLE meetings.agenda_items ADD COLUMN IF NOT EXISTS ceqa_determination_text text;
ALTER TABLE meetings.agenda_items ADD COLUMN IF NOT EXISTS ceqa_guideline_section text;
ALTER TABLE meetings.agenda_items ADD COLUMN IF NOT EXISTS solicitation_id text;
ALTER TABLE meetings.agenda_items ADD COLUMN IF NOT EXISTS is_sole_source boolean;
ALTER TABLE meetings.agenda_items ADD COLUMN IF NOT EXISTS counterparty_name text;
ALTER TABLE meetings.agenda_items ADD COLUMN IF NOT EXISTS counterparty_city_state text;
CREATE INDEX IF NOT EXISTS agenda_items_agenda_artifact_idx
  ON meetings.agenda_items (agenda_artifact_id) WHERE agenda_artifact_id IS NOT NULL;

-- Where the identifier was read, which can differ from the item's: one found in
-- the agenda's text is 'agenda_pdf' even on a 'granicus' item.
ALTER TABLE meetings.item_identifiers ADD COLUMN IF NOT EXISTS record_source text NOT NULL DEFAULT 'granicus';

-- ── Why a vote is blank ───────────────────────────────────────────────────
-- A reason describes this dataset, never the council: the city's documents may
-- still say how members voted. The one exception is no_vote_taken: there was no
-- vote, so nothing is missing. A motion with any filled vote has no reason.
-- vote_gap_reason is one of these codes, and vote_gap_detail its sentence:
--   no_vote_taken         No vote was taken on this motion, as the cited file shows.
--   records_disagree      As read by a program, two records of this vote disagree.
--   tally_mismatch        As read by a program, the count for this vote does not match the members named or present.
--   mover_mismatch        A program could not tell which vote in the minutes belongs to this motion.
--   unreadable            A program read a file for this vote but could not record a vote for each member from it.
--   not_announced         A program found no announced result for this vote in its transcript of the recording.
--   no_minutes_block      A program could not match this motion to one in the minutes. It may still be there.
--   no_minutes_published  This dataset does not have the approved minutes of this meeting yet.
--   no_minutes_document   This dataset has no minutes of this meeting.
--   no_panel_served       This dataset has no list of who voted.
-- vote_gap_source_artifact_id is the file that was read, where there was one.
--
-- record_conflict_note is set where sources differ on a motion, and says how.
-- record_conflict_artifact_ids lists the files. A conflict does
-- not change outcome.
ALTER TABLE meetings.motions ADD COLUMN IF NOT EXISTS vote_gap_reason text;
ALTER TABLE meetings.motions ADD COLUMN IF NOT EXISTS vote_gap_detail text;
ALTER TABLE meetings.motions ADD COLUMN IF NOT EXISTS vote_gap_source_artifact_id bigint REFERENCES meetings.artifacts(artifact_id) ON DELETE NO ACTION;
ALTER TABLE meetings.motions ADD COLUMN IF NOT EXISTS record_conflict_note text;
ALTER TABLE meetings.motions ADD COLUMN IF NOT EXISTS record_conflict_artifact_ids bigint[];
CREATE INDEX IF NOT EXISTS motions_vote_gap_idx
  ON meetings.motions (vote_gap_reason) WHERE vote_gap_reason IS NOT NULL;

-- ── id_redirects: permanent ids that no longer name anything here ─────────
-- new_id is the meeting or item that replaced old_id, and NULL where nothing
-- did.
CREATE TABLE IF NOT EXISTS meetings.id_redirects (
  old_id     text PRIMARY KEY,
  new_id     text,
  changed_on date NOT NULL
);

-- ── publish_runs: the log of publishes to the hosted database ─────────────
-- Only the hosted database has rows here.
CREATE TABLE IF NOT EXISTS meetings.publish_runs (
  run_id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  started_at     timestamptz NOT NULL,
  finished_at    timestamptz NOT NULL DEFAULT now(),
  mode           text        NOT NULL,
  laptop_git_sha text,
  brake_tripped  boolean     NOT NULL DEFAULT false,
  force_reason   text,
  counts         jsonb       NOT NULL DEFAULT '{}'::jsonb
);

-- ── v_votes: each vote with its motion, item, meeting and member ──────────
-- One row per vote. A vote is listed even where its member or agenda item is
-- unknown. A motion with no vote rows is not listed. vote_gap_reason says why a
-- vote_value is blank, where a reason was recorded.
CREATE VIEW meetings.v_votes AS
SELECT b.body_slug,
       m.meeting_date,
       ai.item_number,
       ai.title,
       mo.motion_text,
       mo.motion_class,
       mo.outcome,
       mo.record_source,
       v.member_name,
       mem.canonical_name,
       v.vote_value,
       v.vote_value_source,
       v.person_id,
       v.source_artifact_id,
       mo.panel_status,
       mo.vote_gap_reason,
       v.member_id,
       m.permanent_id  AS meeting_permanent_id,
       ai.permanent_id AS item_permanent_id
  FROM meetings.votes v
  LEFT JOIN meetings.motions      mo  ON mo.motion_id = v.motion_id
  LEFT JOIN meetings.agenda_items ai  ON ai.agenda_item_id = mo.agenda_item_id
  LEFT JOIN meetings.meetings     m   ON m.meeting_id = mo.meeting_id
  LEFT JOIN meetings.bodies       b   ON b.body_slug = m.body_slug
  LEFT JOIN meetings.members      mem ON mem.person_id = v.person_id;

-- ── v_vote_sources: each vote with the files behind it ────────────────────
-- source_url is the file the value was read from (NULL for a blank value),
-- panel_url the city's vote page, and structure_url the video index or minutes
-- the motion was read from. source_video_url is the recording, filled where the
-- value was heard in it. gap_document_url is the file read when no value was
-- taken. A URL starting local: cannot be opened.
CREATE VIEW meetings.v_vote_sources AS
SELECT v.vote_id,
       v.motion_id,
       m.meeting_date,
       ai.item_number,
       v.member_name,
       v.vote_value,
       v.vote_value_source,
       mo.panel_status,
       mo.record_source,
       src.artifact_id   AS source_artifact_id,
       src.artifact_kind AS source_kind,
       src.source_url    AS source_url,
       src.sha256        AS source_sha256,
       src.fetched_at    AS source_fetched_at,
       pan.artifact_id   AS panel_artifact_id,
       pan.source_url    AS panel_url,
       pan.sha256        AS panel_sha256,
       pan.http_status   AS panel_http_status,
       idx.artifact_id   AS structure_artifact_id,
       idx.source_url    AS structure_url,
       idx.sha256        AS structure_sha256,
       CASE WHEN src.artifact_kind LIKE 'vote_clip%' THEN src.source_url ELSE df2.source_url END AS source_video_url,
       mo.vote_gap_reason,
       mo.vote_gap_detail,
       gap.source_url    AS gap_document_url,
       mo.record_conflict_note
  FROM meetings.votes v
  LEFT JOIN meetings.motions      mo  ON mo.motion_id = v.motion_id
  LEFT JOIN meetings.agenda_items ai  ON ai.agenda_item_id = mo.agenda_item_id
  LEFT JOIN meetings.meetings     m   ON m.meeting_id = mo.meeting_id
  LEFT JOIN meetings.artifacts    src ON src.artifact_id = v.source_artifact_id
  LEFT JOIN meetings.artifacts    pan ON pan.artifact_id = mo.panel_artifact_id
  LEFT JOIN meetings.artifacts    idx ON idx.artifact_id = mo.structure_artifact_id
  LEFT JOIN meetings.artifacts    df1 ON df1.artifact_id = src.derived_from_artifact_id
  LEFT JOIN meetings.artifacts    df2 ON df2.artifact_id = df1.derived_from_artifact_id
  LEFT JOIN meetings.artifacts    gap ON gap.artifact_id = mo.vote_gap_source_artifact_id;
