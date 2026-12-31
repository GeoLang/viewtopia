/* tslint:disable */
/* eslint-disable */
export interface GeodatabaseFiles {
    read(name: string): Uint8Array;
    contains(name: string): boolean;
}


export class GeodatabaseLayer {
    free(): void;
    [Symbol.dispose](): void;
    crsCandidates(): string[];
    nextFeatures(): string | undefined;
    constructor(files: GeodatabaseFiles, name: string);
    readonly hasGeometry: boolean;
}

export class ListedLayer {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    isTableWithoutGeometry: boolean;
    name: string;
    tableFile: string;
}

export function listLayers(files: GeodatabaseFiles): ListedLayer[];

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_geodatabaselayer_free: (a: number, b: number) => void;
    readonly __wbg_get_listedlayer_isTableWithoutGeometry: (a: number) => number;
    readonly __wbg_get_listedlayer_name: (a: number) => [number, number];
    readonly __wbg_get_listedlayer_tableFile: (a: number) => [number, number];
    readonly __wbg_listedlayer_free: (a: number, b: number) => void;
    readonly __wbg_set_listedlayer_isTableWithoutGeometry: (a: number, b: number) => void;
    readonly __wbg_set_listedlayer_name: (a: number, b: number, c: number) => void;
    readonly __wbg_set_listedlayer_tableFile: (a: number, b: number, c: number) => void;
    readonly geodatabaselayer_crsCandidates: (a: number) => [number, number];
    readonly geodatabaselayer_hasGeometry: (a: number) => number;
    readonly geodatabaselayer_nextFeatures: (a: number) => [number, number, number, number];
    readonly geodatabaselayer_open: (a: any, b: number, c: number) => [number, number, number];
    readonly listLayers: (a: any) => [number, number, number, number];
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_exn_store: (a: number) => void;
    readonly __externref_table_alloc: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __externref_drop_slice: (a: number, b: number) => void;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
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
