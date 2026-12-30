import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

// Neon's driver sends each query as JSON over https. This answers the same
// request from an ordinary Postgres database through psql, for one row of json
// columns, which is all the service ever asks for. Runs in Node, not the Worker.
export async function answerFromPostgres(address: string, request: Request): Promise<Response> {
  const { query, params } = (await request.json()) as { query: string; params: (string | null)[] };
  const filled = query.replace(/\$(\d+)/g, (_, n) => literal(params[Number(n) - 1] ?? null));
  const { stdout } = await promisify(execFile)(
    'psql',
    [address, '-X', '-At', '-v', 'ON_ERROR_STOP=1', '-c', `SELECT row_to_json(the_row) FROM (${filled}) the_row`],
    { maxBuffer: 50_000_000 },
  );
  const row = JSON.parse(stdout) as Record<string, unknown>;
  return Response.json({
    command: 'SELECT',
    rowCount: 1,
    rowAsArray: true,
    fields: Object.keys(row).map((name) => ({ name, dataTypeID: 3802 })),
    rows: [Object.values(row).map((value) => (value === null ? null : JSON.stringify(value)))],
  });
}

function literal(value: string | null): string {
  return value === null ? 'NULL' : `'${String(value).replaceAll("'", "''")}'`;
}
