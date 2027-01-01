import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import cesium from 'vite-plugin-cesium';
import react from '@vitejs/plugin-react';

// Backend prefixes served by the platform stack's nginx (the viewtopia
// container on 5174), which owns the upstream route table and its own path
// rewrites. Proxying to it rather than to each service keeps dev from having to
// mirror per-service ports, which drift.
const PLATFORM_STACK = 'http://localhost:5174';
const BACKEND_PREFIXES = ['/agent', '/agora', '/api', '/ogc', '/open-data', '/plumb', '/tiles', '/v1/assets', '/v1/archives', '/v1/change-reports', '/v2/tokens', '/jupyter', '/speech'];
// the hosted demo landing page, served from s3 behind the same cloudfront host
const DEMO_LANDING_PAGE_PREFIX = '/try';
const ION_CLIENT_PREFIXES = ['/v1', '/tiletopia_ion_uploads'];

// everything index.html pulls at boot (entry chunks, styles, fonts, the cesium
// runtime the bundle binds to as a global), plus all of cesium's lazy-loaded
// files: building a 3d viewer fetches Workers and Assets on demand, and with
// the origin down that fetch fails inside the render loop and the globe dies
// with cesium's "rendering has stopped" panel while 2d keeps working
const APP_SHELL_GLOBS = [
  'index.html',
  // @panoramax/web-viewer fetches its svg files while it loads, and the app does not start without them
  'assets/*.{js,css,svg,woff,woff2}',
  'cesium/Cesium.js',
  'cesium/Assets/**/*',
  'cesium/ThirdParty/**/*',
  'cesium/Widgets/**/*',
  'cesium/Workers/**/*',
];

// manifest.json: offline/network.ts pings it to tell online from offline, and a
// precached answer would always say online. duckdb workers: dead without wasm.
const PRECACHE_IGNORED_GLOBS = ['manifest.json', 'assets/duckdb-browser-*.worker-*.js'];

// the entry chunk and Cesium.js are 5-6 MB each, past workbox's 2 MB default
const MAX_PRECACHED_FILE_BYTES = 8 * 1024 * 1024;

// @panoramax/web-viewer uses css module scripts (import x from "a.css" with
// { type: "css" }), which rollup can't bundle. Rewrite them to constructable
// stylesheets fed from vite's ?inline css.
function cssModuleScripts() {
  return {
    name: 'css-module-scripts',
    enforce: 'pre',
    transform(code, id) {
      // dev-server ids carry a ?v= cache-busting query, build ids don't
      const file = id.split('?')[0];
      if (!file.includes('@panoramax/web-viewer') || !file.endsWith('.js')) return null;
      return code.replace(
        /import\s+(\w+)\s+from\s*"([^"]+\.css)"\s*with\s*\{\s*type:\s*"css"\s*\};?/g,
        (_m, name, path) =>
          `import ${name}__raw from "${path}?inline";\n` +
          `const ${name} = new CSSStyleSheet();\n${name}.replaceSync(${name}__raw);`,
      );
    },
  };
}

const STATIC_VIEWER_MODE = 'static';

const APP_ROOT = '<div id="react-root">';

function drawSpinnerFirst() {
  return {
    name: 'draw-spinner-first',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        // browsers draw nothing below a plain script or a stylesheet until it has arrived
        // mantine's stylesheet replaces the colours of the theme when it comes after the app
        const stylesheets = html.match(/<link rel="stylesheet"[^>]*>/g) ?? [];
        return stylesheets
          .reduce((page, stylesheet) => page.replace(stylesheet, ''), html)
          .replace(/<script (?=src="[^"]*cesium\/Cesium\.js")/, '<script defer ')
          .replace(APP_ROOT, `${stylesheets.join('\n')}\n${APP_ROOT}`);
      },
    },
  };
}

export default defineConfig(({ mode }) => ({
  // relative addresses, github pages serves the static viewer under /viewtopia/app/
  base: mode === STATIC_VIEWER_MODE ? './' : '/',
  plugins: [
    cssModuleScripts(),
    react(),
    cesium(),
    drawSpinnerFirst(),
    // precaches the app shell only. api responses and map tiles are already
    // cached in IndexedDB by offlineFetch and the cached:// tile protocol, so
    // this worker registers no runtime routes and lets those requests through.
    VitePWA({
      registerType: 'prompt',
      injectRegister: null,
      manifest: false,
      workbox: {
        globPatterns: APP_SHELL_GLOBS,
        globIgnores: PRECACHE_IGNORED_GLOBS,
        maximumFileSizeToCacheInBytes: MAX_PRECACHED_FILE_BYTES,
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [...BACKEND_PREFIXES, DEMO_LANDING_PAGE_PREFIX, ...ION_CLIENT_PREFIXES].map(
          (prefix) => new RegExp(`^${prefix}(/|$)`),
        ),
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  // rollup splits no iife, and geotiff imports its decoders on demand
  worker: { format: 'es' },
  optimizeDeps: {
    exclude: ['@panoramax/web-viewer'],
    // vite finds the imports of a worker when it starts, and reloads the page for new packages
    include: ['@xmldom/xmldom', '@ifc-lite/ids', '@ifc-lite/ids/bridge', '@ifc-lite/parser'],
  },
  resolve: {
    alias: {
      '@': '/src',
      // photo-only entry: the full index eagerly evaluates Map.js, which reads
      // a maplibregl global that doesn't exist in a bundled app and crashes
      // startup. absolute path because the package exports map hides it.
      '@panoramax/web-viewer': fileURLToPath(
        new URL('./node_modules/@panoramax/web-viewer/build/esm/index_photoviewer.js', import.meta.url),
      ),
    },
  },
  server: {
    port: 5173,
    proxy: Object.fromEntries(
      BACKEND_PREFIXES.map((prefix) => [
        prefix,
        { target: PLATFORM_STACK, changeOrigin: true, ws: true },
      ]),
    ),
  },
  build: {
    outDir: mode === STATIC_VIEWER_MODE ? 'dist-static' : 'dist',
    // es2022 for top-level await in @panoramax/web-viewer
    target: 'es2022',
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        manualChunks: {
          deckgl: ['@deck.gl/core', '@deck.gl/geo-layers', '@deck.gl/layers', '@deck.gl/aggregation-layers'],
          maplibre: ['maplibre-gl'],
        },
      },
    },
  },
}));
