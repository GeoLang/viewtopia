# Faster tools in the browser, and the published viewer

Owner, 2026-12-31: the browser should compute as fast as the computer allows, with WebGPU where it helps. Steps 1 and 2
are built, for the tools named under "Strips".

## Where the time goes

Measured 2027-01-01 with `scripts/raster-tool-bench/run.mjs` on spark1, a DGX Spark with an ARM processor: Chromium without a window,
limited to the 10 Cortex-X925 cores. Other jobs ran on the machine at the same time, its load was 5 to 18. The raster has hills with
heights in centimetres, 32-bit cells and tiles of 512. Milliseconds, the median of 5 runs. The slowest total was at most 15 % above the
median, except for the row with *, 3 runs, where it was 52 % above.

One worker, 4096 x 4096 cells:

| Tool | Read and decode | Compute | Write | Rest | Total |
|---|---|---|---|---|---|
| Slope | 856 | 445 | 1452 | 89 | 2842 |
| Aspect | 874 | 541 | 1470 | 85 | 2970 |
| Hillshade | 887 | 299 | 494 | 757 | 2437 |
| Neighbourhood mean, 3 cells around | 887 | 303 | 2592 | 116 | 3898 |
| Neighbourhood median, 3 cells around | 891 | 1129 | 2216 | 118 | 4354 |
| Reclassify | 886 | 123 | 220 | 278 | 1507 |
| Band math, `sqrt(b0) * 2 + 1` | 891 | 414 | 2251 | 131 | 3687 |
| Statistics for each class | 1255 | 754 | 304 | 678 | 2991 |
| Flow direction | 880 | 9486 | 700 | 283 | 11349 |
| Contributing area | 909 | 10317 | 2161 | 82 | 13469 |
| Visible ground, 512 cells far, eye at 300 m * | 139 | 1217 | 25 | 37 | 1418 |
| Visible ground, 1500 cells far, eye at 300 m, one run | 513 | 21480 | 124 | 107 | 22224 |
| Kriging from 200 points, 2048 x 2048 cells | 0 | 35551 | 378 | 72 | 36001 |

- Slope, aspect, hillshade, neighbourhood statistics, reclassify and band math compute for 8 to 26 % of their time. The rest is
  mostly inflating the input and deflating the result.
- Visible ground depends on the heights: with an eye at 2 m in a valley the 1500 cells took 1.1 s.
- Kriging from 200 points on 4096 x 4096 cells is over the limit of one minute.
- Drawing comes after that. Opening the result takes 0.4 to 1.4 s, because all its cells are decoded for the range of the colours.
  Hillshade has no such range, and its first tiles take 0.6 s. It was the same before and after the strips, and now takes as long as the tool.

## Strips

The raster is cut into strips of whole tile rows, up to 8, each in a worker that reads, computes and writes its part. The parts are
joined to the same bytes that one worker writes. Total in milliseconds with the number of workers, the same machine with a load of 14 to 21.
The slowest run with 8 workers was at most 13 % above the median, for the neighbourhood mean 39 %:

| Tool | 1024 x 1024, 1 and 2 workers | 2048 x 2048, 1 and 4 | 4096 x 4096, 1 and 8 |
|---|---|---|---|
| Slope | 204, 156 | 740, 396 | 2842, 1045 |
| Aspect | 207, 186 | 764, 395 | 2970, 1154 |
| Hillshade | 166, 130 | 615, 312 | 2437, 842 |
| Neighbourhood mean | 260, 186 | 992, 440 | 3898, 936 |
| Neighbourhood median | 281, 205 | 1086, 464 | 4354, 943 |
| Reclassify | 110, 90 | 396, 168 | 1507, 337 |
| Band math | 249, 166 | 933, 324 | 3687, 657 |

- Hillshade is also faster in one worker, 1874 ms, after a slow copy of the cells was replaced.
- A worker starts in 10 to 15 ms. Two are already faster on 640 x 640 cells (slope 108 and 97 ms), so a raster with more than one
  row of tiles, 512 rows, is always divided.
- On 4096 x 4096 cells one worker takes 0.6 to 1.0 GB of memory and eight take 0.6 to 1.1 GB, at most 0.4 GB more for the same tool.
  Phones get 2 workers, which is an estimate, no phone was measured.
- Reading gains least. A slope strip needs one row of each neighbour, and a tile is decoded as a whole, so it decodes three tile rows for one.
- A file without tiles or short strips, such as `.asc`, `.png` or a TIFF in one piece, is computed in one worker.

Visible ground and surfaces from points, measured the same way with a load of 1 to 4. The long runs were made once, the others three times:

| Tool | 1 worker | Divided | Memory |
|---|---|---|---|
| Visible ground, 512 cells far | 2301 | 811, 3 workers | 0.1 GB |
| Visible ground, 1500 cells far | 21818 | 5087, 6 workers | 0.6 GB, 0.4 GB in one |
| Kriging from 200 points, 2048 x 2048 cells | 36818 | 5111, 8 workers | 0.4 GB, 0.1 GB in one |

- A worker for visible ground reads the rows from its strip to the observer. The strips do not take equally long: with 6 workers the
  mean was 3.6 s of computing and the whole run took 5.1 s. Strips are whole tile rows, so a small area has fewer strips than workers.
- Surfaces are divided by rows of any number. One more worker computes the leave-one-out errors and the variogram, and a last one writes
  the file. Each worker fits kriging again. The limit on the cells grows with the number of workers.
  The largest run with 2,000 points that it allows, 2300 x 2300 cells, took 64 s in 8 workers and 0.6 GB.

Left in one worker:

- Flow direction: depressions are always filled or breached first, and water crosses the strips.
- The spline from points.
- Statistics for each class: terrano sorts the values of a class before it adds them, so the sums of strips differ in the last digits.
  It needs a terrano function that adds exactly, for example in whole numbers, and returns the sums of a strip.

**The limit stays 4096 x 4096.** At 8192 x 8192 in 9 workers slope took 3.8 s and hillshade 3.4 s, with 3.2 to 3.5 GB of memory.
Opening the slope took 4 s more, and results with 64-bit cells, such as band math, were not drawn: 512 MB without overviews. A higher limit
needs strips that wait for their turn, so that fewer are in memory at once, and overviews in `writeGeotiff` of terrano-wasm.

## Three ways to go faster

| Way | Works in | Cost |
|---|---|---|
| Several workers, each with a strip of the raster and its own memory | Every browser, on any host | The edges of neighbouring strips are read twice. Only for tools that need nearby cells |
| WebGPU | Chrome, Edge, Safari 26. Firefox on Windows and Mac. On Linux it depends on the browser and the graphics card, see "To check" | A shader for each tool, beside the Rust code. 32-bit numbers. 128 MB per buffer unless the device allows more |
| Threads with shared memory in WebAssembly | Pages that are cross-origin isolated (headers COOP and COEP) | See below |

Threads come last. GitHub Pages cannot send the headers, a service worker has to add them. Safari and Firefox on Android do not have
COEP `credentialless`, and with `require-corp` every image of another host needs CORS or a CORP header, which affects basemaps and
WMS. The Rust code needs a nightly compiler and a rebuilt standard library.

## Which tools gain

| Tools | Several workers | WebGPU |
|---|---|---|
| slope, aspect, hillshade, focal, band math, reclassify | Done | Little, they compute for 8 to 26 % of the time, unless the result is drawn from the GPU without a file |
| viewshed | Done | The largest gain of the raster tools, 97 % of a long run is computing |
| class statistics | Not exactly, see "Strips" | No need |
| fill depressions, flow direction, flow accumulation, watershed, flood depth | No, water crosses the strips | Not in the first version. Flow direction and accumulation compute for 77 to 84 % of the time |
| contours, polygons from cells, cells from polygons | Needs joining at the strip edges | No |
| kriging and the other surfaces from points | Done, except for the spline | Yes, kriging is 99 % computing, if 32-bit numbers are exact enough |

## Steps

1. **Measure.** Done for Chromium on spark1 without its graphics card, see above.
2. **Strips in several workers.** Done for the tools under "Strips".
3. **WebGPU for viewshed, then kriging.** Heights are sent as the difference from a base height,
   because 32-bit numbers lose millimetres on large values. Rasters larger than a buffer go in strips. The Rust code stays, for
   browsers without WebGPU and as the reference in tests, with a stated largest difference per tool. A lost device falls back to
   Rust with a message. Slope, hillshade and focal statistics wait for step 4, a shader alone saves at most 0.4 s of 2.8 s.
4. **Draw results from the GPU** without reading them back, so that hillshade and slope change while a slider moves.
5. **Threads,** only if the bench shows a tool that strips and WebGPU do not help, such as flow accumulation.

geoplumb has a wgpu engine with a convolution shader (`crates/geoplumb/src/gpu/`). Its shaders are WGSL, which browsers read too, so
look there before writing a new one.

## The published viewer

It is live at <https://geolang.github.io/viewtopia/app/>, published by `docs.yml` after its browser tests pass. What is left:

1. The quick start does not link to it. The home page does.
2. A first task for each user group that works without a server, with a sample file to open.
3. A try in Safari, in Firefox, on a phone and with an ArcGIS project.

## To check

- Chrome and Firefox on Linux: the sources disagree on which graphics cards have WebGPU switched on.
- Whether results from different graphics cards differ by more than the stated largest difference.
- CI has no graphics card. geoplumb tests its shaders there with lavapipe, a Vulkan driver that runs on the processor.

Sources, read 2026-12-31: [COEP on MDN](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cross-Origin-Embedder-Policy),
[browser support data](https://raw.githubusercontent.com/mdn/browser-compat-data/main/http/headers/Cross-Origin-Embedder-Policy.json),
[GPU limits on MDN](https://developer.mozilla.org/en-US/docs/Web/API/GPUSupportedLimits),
[wasm-bindgen-rayon](https://docs.rs/wasm-bindgen-rayon),
[headers on GitHub Pages](https://github.com/orgs/community/discussions/13309),
[WebGPU support](https://threejsresources.com/webgpu/browser-support), a search summary only.
