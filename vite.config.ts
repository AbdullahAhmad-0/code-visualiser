import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

export default defineConfig({
  plugins: [svelte()],
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    exclude: ['code-visualiser-wasm'],
  },
  server: {
    fs: {
      allow: ['..'],
    },
  },
});
