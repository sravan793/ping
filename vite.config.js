import { defineConfig } from 'vite';

export default defineConfig({
  // relative paths so the same build works locally and on GitHub Pages project sites
  base: './',
  server: { port: 5173, open: true },
  build: { outDir: 'dist' }
});
