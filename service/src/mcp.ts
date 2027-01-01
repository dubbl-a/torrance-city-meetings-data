import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { FAILED, findDecisions, getDecision, Problem } from './database.ts';
import { showDecision, showResults } from './decisions.ts';
import { decisionInput, searchInput } from './input.ts';

const SEARCH = `Search what the City Council of Torrance, California decided, from January 2022 on: agenda items, the motions made on them, and how members voted.

Always send key_words as well as query. Without them the right item is often missed: in a test of 51 questions, a right result was in the first five for 45 with key words and for 38 without. Write 5 to 13 words that name the subject the way an official agenda would, and include synonyms. For "Can I sell food I cook at home?" send "microenterprise home kitchen operations MEHKO cottage food permit ordinance".

How to read the results:
- Results are agenda items, best match first. They are the closest matches there are, so every one of them can be about something else. If none is about the subject, say that no decision on it was found in this record.
- since and until filter by meeting date. They are the only way to filter by date: a date written in query or key_words does not.
- An item with no motion of its own may still have been decided, for example along with the consent calendar. Read its notes before you say what happened.
- outcome is what happened to the motion, not to the request. "approved" can mean that a motion to deny was approved, so read the motion's text.
- A blank vote is not a no or an absence. It means this record has no value for that member. The city's minutes may still say how that member voted.
- A count that is not shown is zero. Anything else that is not shown is empty in the record.
- Most votes were read from the city's minutes. Some, mostly recent, were read from a machine transcript of the clerk's announcement on the recording, which can be wrong. fetch names the source of every vote.
- The record does not cover what else was said at the meeting.

Use fetch with a result's id to get every member's vote and its source.`;

const FETCH = `Get one decision of the City Council of Torrance, California in full, by the id that search gave.

text is a readable account of the whole decision: the meeting, the item, every motion with its own text and outcome, every member's vote and the source it was read from, the notes, and links to the video and the agenda.

Read a motion's text together with its outcome: "approved" can mean that a motion to deny was approved. If the id was merged into another item, you get that item, and metadata.redirected_from holds the id you sent.

Most votes were read from the city's minutes. Some, mostly recent, were read from a machine transcript of the clerk's announcement on the recording, which can be wrong. A blank vote is not a no or an absence. It means this record has no value for that member. The city's minutes may still say how that member voted.`;

const READ_ONLY = { readOnlyHint: true, openWorldHint: false };

const dates = {
  data_through: z.string().describe('The last meeting date with a recorded motion.'),
  last_published: z.string().describe('When the data was last published, in UTC.'),
  known_gaps: z.string().describe('A page that lists what the record is missing.'),
};

const searchOutput = z.looseObject({
  results: z.array(
    z.looseObject({
      id: z.string().describe('Send this to fetch.'),
      title: z.string().describe("The clerk's own title for the item."),
      url: z.string().describe('The video at this item, or else the agenda.'),
      motions: z
        .array(
          z.looseObject({
            text: z.string(),
            outcome: z.string().optional().describe('What happened to the motion.'),
            counts: z.record(z.string(), z.number()).optional().describe('Votes by value. A count not shown is zero.'),
            names: z.record(z.string(), z.array(z.string())).optional().describe('Members whose vote was not aye.'),
          }),
        )
        .optional(),
      notes: z.array(z.string()).optional().describe('What to know before relying on this item.'),
    }),
  ),
  items_matched: z.number().describe('How many items matched, including those not returned.'),
  ...dates,
});

const fetchOutput = z.object({
  id: z.string(),
  title: z.string(),
  url: z.string().describe('The video at this item, or else the agenda.'),
  text: z.string().describe('The whole decision, to read.'),
  metadata: z.looseObject({ json_url: z.string().describe('The same decision as JSON.'), ...dates }),
});

type Call = { database: string; origin: string; counted: (results: number) => void };

function buildServer({ database, origin, counted }: Call): McpServer {
  const server = new McpServer(
    { name: 'torrance-council-record', title: 'Torrance City Council decisions', version: '1.0.0' },
    // The tools never change, so there is nothing for a client to listen for.
    { capabilities: { tools: { listChanged: false } } },
  );
  server.registerTool(
    'search',
    {
      title: 'Search council decisions',
      description: SEARCH,
      inputSchema: searchInput,
      outputSchema: searchOutput,
      annotations: READ_ONLY,
    },
    (input) =>
      answer(async () => {
        const found = showResults(await findDecisions(database, input, 10), origin);
        counted(found.results.length);
        return found;
      }),
  );
  server.registerTool(
    'fetch',
    {
      title: 'Get one council decision',
      description: FETCH,
      inputSchema: decisionInput,
      outputSchema: fetchOutput,
      annotations: READ_ONLY,
    },
    ({ id }) =>
      answer(async () => {
        const { decision, about } = await getDecision(database, id);
        counted(1);
        return showDecision(decision, about, origin);
      }),
  );
  return server;
}

// The SDK sends the text of an error it catches, so none may reach it.
async function answer<T extends Record<string, unknown>>(work: () => Promise<T>) {
  try {
    const structuredContent = await work();
    return { structuredContent, content: [{ type: 'text' as const, text: JSON.stringify(structuredContent) }] };
  } catch (error) {
    const message = error instanceof Problem ? error.message : FAILED;
    return { isError: true as const, content: [{ type: 'text' as const, text: message }] };
  }
}

export async function serveMcp(request: Request, body: unknown, call: Call): Promise<Response> {
  const handler = createMcpHandler(() => buildServer(call), {
    responseMode: 'json',
    keepAliveMs: 0,
    maxSubscriptions: 0,
    logger: {},
  });
  const response = await handler.fetch(request, { parsedBody: body });
  // A 2025 client gets its answer as a stream that starts before the tool has
  // run. Reading it to the end lets the log line count what was found.
  return new Response(response.body && (await response.text()), response);
}

export const mcpError = (status: number, code: number, message: string) =>
  Response.json({ jsonrpc: '2.0', error: { code, message }, id: null }, { status });
