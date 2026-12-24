/* tslint:disable */
/* eslint-disable */

export class Scan {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    nearestPoint(x: number, y: number, z: number): string | undefined;
    placeOnEarth(epsg_code: number | null | undefined, on_tile: Function): string;
    placeOnEmptyBackground(metres_per_unit: number, on_tile: Function): string;
    projectionsNear(longitude: number, latitude: number): string;
    slice(from: Float64Array | number[], to: Float64Array | number[], width_metres: number): Slice;
    readonly summary: string;
}

export class Slice {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    readonly classifications: Uint8Array;
    readonly colors: Uint8Array;
    readonly intensities: Uint16Array;
    readonly onePointIn: number;
    readonly places: Float32Array;
}

export function openScan(names: string[], lengths: Float64Array | number[], read_slices: Function[], most_points: number, on_progress: Function, on_preview: Function): Scan;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_scan_free: (a: number, b: number) => void;
    readonly __wbg_slice_free: (a: number, b: number) => void;
    readonly openScan: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: any, i: any) => [number, number, number];
    readonly scan_nearestPoint: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly scan_placeOnEarth: (a: number, b: number, c: any) => [number, number, number, number];
    readonly scan_placeOnEmptyBackground: (a: number, b: number, c: any) => [number, number, number, number];
    readonly scan_projectionsNear: (a: number, b: number, c: number) => [number, number, number, number];
    readonly scan_slice: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly scan_summary: (a: number) => [number, number, number, number];
    readonly slice_classifications: (a: number) => [number, number];
    readonly slice_colors: (a: number) => [number, number];
    readonly slice_intensities: (a: number) => [number, number];
    readonly slice_onePointIn: (a: number) => number;
    readonly slice_places: (a: number) => [number, number];
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_exn_store: (a: number) => void;
    readonly __externref_table_alloc: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __externref_drop_slice: (a: number, b: number) => void;
    readonly __externref_table_dealloc: (a: number) => void;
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
