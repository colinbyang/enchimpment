import { cloudflare } from '@cloudflare/vite-plugin';
import { defineConfig } from 'vite';

// The plugin runs the online rooms on this computer too, so `npm run dev` is all you need.
export default defineConfig({ plugins: [cloudflare()] });
