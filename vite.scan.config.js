import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import cesium from 'vite-plugin-cesium';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: 'scan',
  cacheDir: '../node_modules/.vite-scan',
  // github pages serves the page under the repository name
  base: './',
  plugins: [react(), cesium()],
  worker: { format: 'es' },
  server: {
    port: 5181,
    fs: { allow: [fileURLToPath(new URL('.', import.meta.url))] },
  },
  build: {
    target: 'es2022',
    outDir: '../dist-scan',
    emptyOutDir: true,
  },
});
