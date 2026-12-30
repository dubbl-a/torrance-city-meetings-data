-- Search the council's decisions by subject, best match first.
--
-- Answers: what did the council decide about something, when you don't know the
-- words the agenda used? Edit the params row, and keep ::date after a date.
-- question is a plain question. key_words are 5 to 13 words an agenda would use
-- for the subject, synonyms included. When given, they are searched instead of
-- the words of the question, and the right item is found more often. A number
-- written with its word, as in "ordinance 3966" or "resolution 2024-55", is
-- looked for in both. since and until filter by meeting date. An item with
-- several motions fills several rows. For one item in full, with every member's
-- vote and where it was read, run SELECT search.get_decision('<id>').
--
-- Caveats: these are the closest matches there are. When the record has nothing
-- on a subject, every one of them is about something else, or there are none.
-- outcome is what happened to the motion, and that can be a motion to deny, so
-- read motion_text with it. An item with no motion of its own may still have been
-- decided, for example with the consent calendar, so read notes before saying
-- what happened. In votes, blank counts members this record has no value for. It
-- is never a no.

WITH params AS (
  SELECT 'Can I sell food I cook at home?'::text AS question,
         'microenterprise home kitchen operations MEHKO cottage food permit ordinance'::text AS key_words,
         NULL::date AS since,
         NULL::date AS until
)
SELECT (r ->> 'rank')::int       AS rank,
       r -> 'meeting' ->> 'date' AS meeting_date,
       r ->> 'title'             AS title,
       mo ->> 'text'             AS motion_text,
       mo ->> 'outcome'          AS outcome,
       mo -> 'counts'            AS votes,
       r -> 'notes'              AS notes,
       r ->> 'id'                AS id
  FROM params p
 CROSS JOIN LATERAL jsonb_array_elements(
         search.find_decisions(p.question, p.key_words, p.since, p.until, 10) -> 'results') AS r
  LEFT JOIN LATERAL jsonb_array_elements(r -> 'motions') AS mo ON true
 ORDER BY rank, (mo ->> 'number')::int;
