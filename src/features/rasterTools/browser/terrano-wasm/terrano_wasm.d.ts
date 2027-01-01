/* tslint:disable */
/* eslint-disable */

export function aspect(heights: Float64Array | number[], width: number, height: number): Float64Array;

export function bandMath(bands: Float64Array | number[], width: number, height: number, formula: string): Float64Array;

export function contours(heights: Float64Array | number[], width: number, height: number, interval: number, base: number): Float64Array;

export function contributingArea(heights: Float64Array | number[], width: number, height: number, cell_size: number, depressions: string, partition: string): Float64Array;

export function drainageBasins(heights: Float64Array | number[], width: number, height: number, cell_size: number, depressions: string): Float64Array;

export function floodDepth(heights: Float64Array | number[], width: number, height: number, water_level: number, starts: Uint32Array | number[]): Float64Array;

export function flowDirection(heights: Float64Array | number[], width: number, height: number, cell_size: number, depressions: string): Float64Array;

export function focalStats(cells: Float64Array | number[], width: number, height: number, radius: number, shape: string, statistic: string): Float64Array;

export function hillshade(heights: Float64Array | number[], width: number, height: number, cell_size: number, azimuth: number, altitude: number): Uint8Array;

export function polygonize(cells: Float64Array | number[], width: number, height: number): Float64Array;

export function rasterize(polygons: Float64Array | number[], width: number, height: number): Float64Array;

export function reclassify(cells: Float64Array | number[], width: number, height: number, classes: Float64Array | number[]): Float64Array;

export function removeDepressions(heights: Float64Array | number[], width: number, height: number, cell_size: number, depressions: string): Float64Array;

export function slope(heights: Float64Array | number[], width: number, height: number, cell_size: number, unit: string): Float64Array;

export function viewshed(heights: Float64Array | number[], width: number, height: number, cell_size: number, column: number, row: number, eye_height: number, radius: number, first_row: number, row_count: number): Float64Array;

export function writeGeotiff(bands: Float64Array | number[], width: number, height: number, epsg: number, is_degrees: boolean, origin_x: number, origin_y: number, cell_size: number, sample_format: string, nodata: number): Uint8Array;

export function zonalStats(cells: Float64Array | number[], classes: Float64Array | number[], width: number, height: number): Float64Array;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly aspect: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly bandMath: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number, number];
    readonly contours: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number, number];
    readonly contributingArea: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => [number, number, number, number];
    readonly drainageBasins: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number, number, number];
    readonly floodDepth: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number, number, number];
    readonly flowDirection: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number, number, number];
    readonly focalStats: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => [number, number, number, number];
    readonly hillshade: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number, number, number];
    readonly polygonize: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly rasterize: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly reclassify: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number, number];
    readonly removeDepressions: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number, number, number];
    readonly slope: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number, number, number];
    readonly viewshed: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number) => [number, number, number, number];
    readonly writeGeotiff: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number) => [number, number, number, number];
    readonly zonalStats: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number, number];
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
