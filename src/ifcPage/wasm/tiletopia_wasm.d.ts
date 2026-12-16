/* tslint:disable */
/* eslint-disable */

export class IfcModel {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    takeGlb(uri: string): Uint8Array | undefined;
    tileUris(): string[];
    readonly elements: string;
    readonly missingGeometry: string | undefined;
    readonly tileset: string;
}

export function addProperty(source: Uint8Array, express_ids: Uint32Array, set_name: string, name: string, value: any): Uint8Array;

export function changeProperty(source: Uint8Array, express_id: number, key: string, value: any): Uint8Array;

export function openIfc(source: Uint8Array, on_progress: Function): IfcModel;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly _ZdlPv: (a: number) => void;
    readonly _Znwm: (a: number) => number;
    readonly __wbg_ifcmodel_free: (a: number, b: number) => void;
    readonly addProperty: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: any) => [number, number, number, number];
    readonly changeProperty: (a: number, b: number, c: number, d: number, e: number, f: any) => [number, number, number, number];
    readonly ifcmodel_elements: (a: number) => [number, number];
    readonly ifcmodel_missingGeometry: (a: number) => [number, number];
    readonly ifcmodel_takeGlb: (a: number, b: number, c: number) => [number, number];
    readonly ifcmodel_tileUris: (a: number) => [number, number];
    readonly ifcmodel_tileset: (a: number) => [number, number];
    readonly openIfc: (a: number, b: number, c: any) => [number, number, number];
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_exn_store: (a: number) => void;
    readonly __externref_table_alloc: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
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
