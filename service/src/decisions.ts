// The documents the two database functions return, and how the tools show them.

type Link = { url: string };
type Vote = { member: string; vote: string | null; source: { kind: string; url: string | null } | null };
type Motion = {
  number: number;
  text: string;
  motion_class: string | null;
  outcome: string | null;
  moved_by: string | null;
  seconded_by: string | null;
  counts: Record<string, number>;
  names: Record<string, string[]>;
  record_conflict_note: string | null;
};
type Item = {
  id: string;
  title: string;
  item_number: string | null;
  section: string | null;
  section_kind: string | null;
  closed_session: boolean;
  meeting: { id: string; date: string; kind: string | null; title: string | null };
  notes: string[];
  links: {
    source: (Link & { kind: string }) | null;
    agenda: (Link & { page: number | null }) | null;
    video: (Link & { offset_seconds: number | null }) | null;
  };
};
type Result = Item & { rank: number; matched_by: string; motions: Motion[] };

export type Decision = Item & {
  motions: (Motion & { votes: Vote[] })[];
  identifiers: { type: string; value: string; as_printed: string | null }[];
  same_number: string[];
  redirected_from?: string;
};
export type Withdrawn = { id: string; withdrawn: true; withdrawn_on: string };
export type Found = {
  results: Result[];
  items_matched: number;
  words_from: string | null;
  words_searched: string[];
  data_through: string;
  last_published: string;
};

export const KNOWN_GAPS = 'https://github.com/dubbl-a/torrance-city-meetings-data#known-gaps';

// Every answer carries these.
export const freshness = ({ data_through, last_published }: Found) => ({
  data_through,
  last_published,
  known_gaps: KNOWN_GAPS,
});

export const jsonUrl = (origin: string, id: string) => `${origin}/v1/decisions/${encodeURI(id)}`;

export function showResults(found: Found, origin: string) {
  const { results, items_matched, ...rest } = found;
  return {
    results: results.map(({ id, title, ...item }) => ({
      id,
      title,
      url: pageFor(item.links, jsonUrl(origin, id)),
      ...withoutEmpty(item),
    })),
    items_matched,
    ...withoutEmpty(rest),
    known_gaps: KNOWN_GAPS,
  };
}

export function showDecision(decision: Decision, about: Found, origin: string) {
  const { id, title, meeting, item_number, section, links, redirected_from } = decision;
  const json_url = jsonUrl(origin, id);
  return {
    id,
    title,
    url: pageFor(links, json_url),
    text: account(decision, about),
    metadata: {
      ...withoutEmpty({ meeting_date: meeting.date, meeting_kind: meeting.kind, item_number, section, redirected_from }),
      json_url,
      ...freshness(about),
    },
  };
}

// A page a person can open. A video with no known moment opens at the start of
// the whole meeting, so the agenda is the better page then.
function pageFor({ video, agenda, source }: Item['links'], otherwise: string): string {
  if (video && video.offset_seconds !== null) return video.url;
  return agenda?.url ?? source?.url ?? otherwise;
}

// Drops nulls, empty lists and objects, and zeros under counts. A zero anywhere
// else is a fact, such as a video that starts at second 0.
function withoutEmpty<T extends object>(value: T): Partial<T> {
  return (prune(value) ?? {}) as Partial<T>;
}

function prune(value: unknown, key?: string): unknown {
  if (Array.isArray(value)) return value.length ? value.map((entry) => prune(entry)) : undefined;
  if (typeof value !== 'object') return value;
  const kept = Object.entries(value ?? {})
    .map(([name, entry]) => [name, key === 'counts' && entry === 0 ? undefined : prune(entry, name)] as const)
    .filter(([, entry]) => entry !== undefined);
  return kept.length ? Object.fromEntries(kept) : undefined;
}

function account(decision: Decision, about: Found): string {
  const { meeting, links } = decision;
  const video = links.video && (links.video.offset_seconds === null ? 'Video of the whole meeting' : 'Video at this item');
  return [
    decision.title,
    '',
    `Meeting: ${[meeting.title, meeting.date, meeting.kind].filter(Boolean).join(', ')}`,
    decision.item_number && `Item: ${decision.item_number}`,
    decision.section && `Section: ${decision.section}`,
    decision.closed_session && 'This item was in closed session.',
    `Id: ${decision.id}`,
    decision.redirected_from && `The id you asked for, ${decision.redirected_from}, was merged into this item.`,
    decision.identifiers.length > 0 && `Named in the item: ${decision.identifiers.map((it) => `${it.type} ${it.value}`).join(', ')}`,
    decision.same_number.length > 0 && `Other items with this number at the meeting: ${decision.same_number.join(', ')}`,
    ...(decision.notes.length > 0 ? ['', 'Notes', ...decision.notes.map((note) => `- ${note}`)] : []),
    ...decision.motions.flatMap(motionLines),
    '',
    'Links',
    video && `- ${video}: ${links.video?.url}`,
    links.agenda && `- Agenda${links.agenda.page === null ? '' : `, page ${links.agenda.page}`}: ${links.agenda.url}`,
    links.source && `- Source (${links.source.kind}): ${links.source.url}`,
    '',
    `The record runs through ${about.data_through} and was last published ${about.last_published}. Known gaps: ${KNOWN_GAPS}`,
  ]
    .filter((line) => typeof line === 'string')
    .join('\n');
}

// Minutes are named as the record names them. "transcript" alone would not say
// what it is a transcript of, or that a machine wrote it.
const TRANSCRIPT = "machine transcript of the clerk's announcement on the recording";

// The motion's own words come before its outcome: "approved" can mean that a
// motion to deny was approved.
function motionLines(motion: Decision['motions'][number]) {
  const counts = Object.entries(motion.counts)
    .filter(([, count]) => count > 0)
    .sort(([a], [b]) => Number(b === 'aye') - Number(a === 'aye'));
  return [
    '',
    `Motion ${motion.number}`,
    `Text: ${motion.text}`,
    `Outcome of the motion: ${motion.outcome ?? 'not recorded'}`,
    motion.motion_class && `Kind: ${motion.motion_class}`,
    motion.moved_by && `Moved by: ${motion.moved_by}`,
    motion.seconded_by && `Seconded by: ${motion.seconded_by}`,
    motion.record_conflict_note && `record_conflict_note: ${motion.record_conflict_note}`,
    `Votes: ${counts.map(([vote, count]) => `${count} ${vote}`).join(', ') || 'the record lists none'}`,
    ...motion.votes.map(({ member, vote, source }) => {
      const from = [source?.kind === 'transcript' ? TRANSCRIPT : source?.kind, source?.url].filter(Boolean).join(', ');
      return `- ${member}: ${vote ?? 'blank, this record has no value for this member'}${from && ` (${from})`}`;
    }),
    motion.votes.some(({ vote }) => vote === null) &&
      "A blank is not a no or an absence. The city's minutes may still say how the member voted.",
  ];
}
