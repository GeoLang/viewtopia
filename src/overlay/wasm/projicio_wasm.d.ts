/* tslint:disable */
/* eslint-disable */

export function missing_grids_at(spec: string, coordinates: Float64Array | number[]): string[];

export function register_grid(name: string, bytes: Uint8Array | number[]): void;

export function registered_grids(): string[];

export function transform_coordinates(from: string, to: string, coordinates: Float64Array | number[]): Float64Array;

export function transform_coordinates_without_ballpark(from: string, to: string, coordinates: Float64Array | number[]): Float64Array;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly missing_grids_at: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly register_grid: (a: number, b: number, c: number, d: number) => [number, number];
    readonly registered_grids: () => [number, number];
    readonly transform_coordinates: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number, number];
    readonly transform_coordinates_without_ballpark: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number, number];
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __externref_drop_slice: (a: number, b: number) => void;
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
