import { vi } from 'vitest';

export type Query = { query: string; params: (string | null)[] };

// Stands in for the database at the network, so the real driver runs. Each
// answer is used once, in order, and the last one repeats.
export function fakeDatabase(...answers: ((init: RequestInit) => Response | Promise<Response>)[]): Query[] {
  const asked: Query[] = [];
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    asked.push(JSON.parse(String(init.body)) as Query);
    const answer = answers[Math.min(asked.length, answers.length) - 1];
    if (!answer) throw new Error('This test expected no query.');
    return answer(init);
  });
  return asked;
}

export const row = (columns: Record<string, unknown>) => () =>
  Response.json({
    command: 'SELECT',
    rowCount: 1,
    rowAsArray: true,
    fields: Object.keys(columns).map((name) => ({ name, dataTypeID: 3802 })),
    rows: [Object.values(columns).map((value) => (value === null ? null : JSON.stringify(value)))],
  });

// What Neon sends when Postgres refused the query.
export const refused = (code: string, message: string) => () => Response.json({ code, message }, { status: 400 });

export const unreachable = () => {
  throw new TypeError('connect ECONNREFUSED secret-host.example.test');
};
