import { bindings, defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'torrance-council-record',
    compatibilityDate: '2026-12-01',
    entrypoint: './src/index.ts',
    workersDev: true,
    previewUrls: false,
    // Follows the Cache-Control header each answer carries. GET only.
    cache: { enabled: true },
    // An invocation log keeps the caller's address and the whole request URL,
    // so only the one line that src/index.ts writes is recorded.
    observability: {
      redactQueryString: true,
      logs: { enabled: true, invocationLogs: false },
      traces: { enabled: false },
    },
    env: {
      // The value is set on the Worker, never here.
      DATABASE_URL: bindings.secret(),
      // Counted separately in each Cloudflare location, and approximate. AI apps
      // send many people's requests from a few addresses, so don't lower the first.
      PER_ADDRESS: bindings.rateLimit({ namespace: '7301', simple: { limit: 120, period: 60 } }),
      OVERALL: bindings.rateLimit({ namespace: '7302', simple: { limit: 1000, period: 60 } }),
    },
  },
});
