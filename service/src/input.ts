import { z } from 'zod';

// Both the web routes and the MCP tools check their input here, before the
// database is called. Every message says what to send instead.

const text = (max: number, missing: string) =>
  z
    .string(missing)
    .max(max, `send ${max} characters or fewer`)
    .refine((value) => value.isWellFormed() && !value.includes('\0'), 'send plain text, without null characters');

const day = z.iso
  .date('send a real date written YYYY-MM-DD')
  // Postgres has no year zero.
  .refine((value) => !value.startsWith('0000'), 'send a real date written YYYY-MM-DD');

const nothingToSearch = 'send a question or a few words, up to 500 characters';
const noId = 'send the id of a decision as search gave it, up to 200 characters';

// A name that is not known would be dropped, and a dropped filter changes the
// answer, so it is refused.
const onlyKnown = <Shape extends z.ZodRawShape>(shape: Shape) =>
  z.strictObject(shape, {
    error: (issue) => {
      if (issue.code !== 'unrecognized_keys') return undefined;
      const sent = issue.keys.map((key) => `"${key}"`).join(', ');
      const what = issue.keys.length > 1 ? 'are not names that work here' : 'is not a name that works here';
      return `${sent} ${what}. The names that work are ${Object.keys(shape).join(', ')}`;
    },
  });

const searchFields = {
  query: text(500, nothingToSearch).trim().min(1, nothingToSearch).describe('The question, in plain words.'),
  key_words: text(500, 'send words, up to 500 characters')
    .optional()
    .describe('5 to 13 words that name the subject as an official agenda would, with synonyms. Always send these.'),
  since: day.optional().describe('Only meetings on or after this date, YYYY-MM-DD.'),
  until: day.optional().describe('Only meetings on or before this date, YYYY-MM-DD.'),
};

type Dates = { since?: string | undefined; until?: string | undefined };
const inOrder = ({ since, until }: Dates) => !since || !until || since <= until;
const outOfOrder = { path: ['since'], error: 'send a date that is not after until' };

export const searchInput = onlyKnown(searchFields).refine(inOrder, outOfOrder);

// The web address calls the question q.
const { query, ...filters } = searchFields;

export const webSearchInput = onlyKnown({
  q: query,
  ...filters,
  limit: z
    .string()
    .regex(/^([1-9]|1\d|2[0-5])$/, 'send a whole number from 1 to 25')
    .default('10')
    .transform(Number),
})
  .refine(inOrder, outOfOrder)
  .transform(({ q, ...rest }) => ({ query: q, ...rest }));

export const decisionInput = onlyKnown({
  id: text(200, noId).trim().min(1, noId).describe('The id of a decision, exactly as search gave it.'),
});
