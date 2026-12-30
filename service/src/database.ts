import { neon, NeonDbError } from '@neondatabase/serverless';
import type { Decision, Found, Withdrawn } from './decisions.ts';

// A problem the caller is told about, in these words. Anything else that goes
// wrong is answered with a general message.
export class Problem extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const FAILED = 'Something went wrong here. Try again, and report it if it keeps happening.';

const UNAVAILABLE =
  'The database is not available. Try again in a few seconds. If that keeps failing, it may have reached a monthly limit, and will stay off until that resets.';

// Longer than the login's own 5 second limit on a query, plus a few seconds for
// a sleeping database to wake.
const TIME_LIMIT_MS = 10_000;

export async function findDecisions(
  address: string,
  search: { query: string; key_words?: string | undefined; since?: string | undefined; until?: string | undefined },
  limit: number,
): Promise<Found> {
  const { answer } = await ask<{ answer: Found }>(
    address,
    'SELECT search.find_decisions($1, $2, $3::date, $4::date, $5::integer) AS answer',
    [search.query, search.key_words ?? null, search.since ?? null, search.until ?? null, limit],
  );
  return answer;
}

export async function getDecision(address: string, id: string): Promise<{ decision: Decision; about: Found }> {
  // Only find_decisions gives the dates every answer carries. Asked for nothing,
  // it returns them and no results.
  const { decision, about } = await ask<{ decision: Decision | Withdrawn | null; about: Found }>(
    address,
    "SELECT search.get_decision($1) AS decision, search.find_decisions('', NULL, NULL, NULL, 1) AS about",
    [id],
  );
  if (!decision) throw new Problem(404, 'No decision has this id. Use search to find the right one.');
  if ('withdrawn' in decision) {
    throw new Problem(410, `This decision was withdrawn from the record on ${decision.withdrawn_on}. Use search to find others.`);
  }
  return { decision, about };
}

async function ask<Row>(address: string, query: string, params: unknown[]): Promise<Row> {
  const sql = neon(address);
  const once = async () => {
    const [row] = await sql.query(query, params, { fetchOptions: { signal: AbortSignal.timeout(TIME_LIMIT_MS) } });
    return row as Row;
  };
  try {
    try {
      return await once();
    } catch (error) {
      if (!neverConnected(error)) throw error;
      return await once();
    }
  } catch (error) {
    // 57014: Postgres stopped the query at its own time limit. 53000: a quota of
    // the Neon plan is used up, which can last until the next billing period.
    if (neverConnected(error) || ranOutOfTime(error) || (error instanceof NeonDbError && ['57014', '53000'].includes(error.code ?? ''))) {
      throw new Problem(503, UNAVAILABLE);
    }
    throw error;
  }
}

function ranOutOfTime(error: unknown): boolean {
  const cause = error instanceof NeonDbError ? error.sourceError : error;
  return cause instanceof Error && (cause.name === 'TimeoutError' || cause.name === 'AbortError');
}

// Postgres gives every refusal a code, so an error without one never got there.
// The codes here are its own ways to say that a connection failed or was lost.
function neverConnected(error: unknown): boolean {
  if (ranOutOfTime(error)) return false;
  return !(error instanceof NeonDbError) || !error.code || /^(08|57P0[1-3]|53300)/.test(error.code);
}
