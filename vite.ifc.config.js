import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import cesium from 'vite-plugin-cesium';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: 'ifc',
  cacheDir: '../node_modules/.vite-ifc',
  // github pages serves the page under the repository name
  base: './',
  plugins: [react(), cesium()],
  worker: { format: 'es' },
  server: {
    port: 5180,
    fs: { allow: [fileURLToPath(new URL('.', import.meta.url))] },
  },
  build: {
    target: 'es2022',
    outDir: '../dist-ifc',
    emptyOutDir: true,
  },
});
