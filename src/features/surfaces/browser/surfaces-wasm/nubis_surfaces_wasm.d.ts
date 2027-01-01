/* tslint:disable */
/* eslint-disable */

export class ComputedSurface {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    takeCells(): Float64Array;
    readonly cellSize: number;
    readonly columns: number;
    readonly north: number;
    readonly rows: number;
    readonly summary: string;
    readonly west: number;
}

export class Refusal {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    readonly finestCellSize: number | undefined;
    readonly reason: string;
}

export class Samples {
    free(): void;
    [Symbol.dispose](): void;
    computeSurface(utmPlaces: Float64Array | number[], cellSize: number | null | undefined, mostCells: number): ComputedSurface;
    constructor(longitudesLatitudesValues: Float64Array | number[], method: string);
    readonly count: number;
    readonly epsg: number;
    readonly longitudesLatitudes: Float64Array;
}

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_computedsurface_free: (a: number, b: number) => void;
    readonly __wbg_get_computedsurface_cellSize: (a: number) => number;
    readonly __wbg_get_computedsurface_columns: (a: number) => number;
    readonly __wbg_get_computedsurface_north: (a: number) => number;
    readonly __wbg_get_computedsurface_rows: (a: number) => number;
    readonly __wbg_get_computedsurface_summary: (a: number) => [number, number];
    readonly __wbg_get_computedsurface_west: (a: number) => number;
    readonly __wbg_get_refusal_finestCellSize: (a: number) => [number, number];
    readonly __wbg_get_refusal_reason: (a: number) => [number, number];
    readonly __wbg_refusal_free: (a: number, b: number) => void;
    readonly __wbg_samples_free: (a: number, b: number) => void;
    readonly computedsurface_takeCells: (a: number) => [number, number];
    readonly samples_computeSurface: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly samples_count: (a: number) => number;
    readonly samples_epsg: (a: number) => number;
    readonly samples_longitudesLatitudes: (a: number) => [number, number];
    readonly samples_new: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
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
