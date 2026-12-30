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

const searchFields = z.object({
  query: text(500, nothingToSearch).trim().min(1, nothingToSearch).describe('The question, in plain words.'),
  key_words: text(500, 'send words, up to 500 characters')
    .optional()
    .describe('5 to 13 words that name the subject as an official agenda would, with synonyms. Always send these.'),
  since: day.optional().describe('Only meetings on or after this date, YYYY-MM-DD.'),
  until: day.optional().describe('Only meetings on or before this date, YYYY-MM-DD.'),
});

type Dates = { since?: string | undefined; until?: string | undefined };
const inOrder = ({ since, until }: Dates) => !since || !until || since <= until;
const outOfOrder = { path: ['since'], error: 'send a date that is not after until' };

export const searchInput = searchFields.refine(inOrder, outOfOrder);

export const webSearchInput = searchFields
  .extend({
    limit: z
      .string()
      .regex(/^([1-9]|1\d|2[0-5])$/, 'send a whole number from 1 to 25')
      .default('10')
      .transform(Number),
  })
  .refine(inOrder, outOfOrder);

export const decisionInput = z.object({
  id: text(200, noId).trim().min(1, noId).describe('The id of a decision, exactly as search gave it.'),
});
