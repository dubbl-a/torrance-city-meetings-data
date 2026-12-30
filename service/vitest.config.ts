import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';
import { answerFromPostgres } from './test/neon-stand-in.ts';

// test/real-data.test.ts runs only when this names a database that holds the
// two search functions. CI has none.
const address = process.env.TEST_DATABASE_URL;

export default defineConfig({
  plugins: [
    cloudflareTest({
      config: true,
      miniflare: {
        // Not a real login. The driver turns the host into an https address, which
        // the tests answer themselves.
        bindings: { DATABASE_URL: 'postgresql://reader:none@db.example.test/record' },
        ...(address ? { outboundService: (request: Request) => answerFromPostgres(address, request) } : {}),
      },
    }),
  ],
  test: {
    include: ['test/*.test.ts'],
    provide: { realData: Boolean(address) },
    // Every request logs a line, so show them only for a test that failed.
    silent: 'passed-only',
  },
});

declare module 'vitest' {
  interface ProvidedContext {
    realData: boolean;
  }
}
