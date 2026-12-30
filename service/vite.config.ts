import { cloudflare } from '@cloudflare/vite-plugin';
import { defineConfig } from 'vite';

// What `cf dev` and `cf build` run. The Worker itself is in cloudflare.config.ts.
export default defineConfig({ plugins: [cloudflare()] });
