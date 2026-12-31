/* tslint:disable */
/* eslint-disable */
export type FilePlace =
| {
    kind: 'site';
    longitudeDegrees: number;
    latitudeDegrees: number;
    heightMetres: number;
    xAxisFromEastRadians: number;
}
| {
    kind: 'mapConversion';
    crs: string;
    eastings: number;
    northings: number;
    mapUnit: 'degree' | { metres: number };
    orthogonalHeightMetres: number;
    xAxisFromGridEastRadians: number;
}
| { kind: 'unusable'; reason: string };



export class IfcModel {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    takeGlb(uri: string): Uint8Array | undefined;
    takeSolidIndices(): Uint32Array;
    takeSolidPositions(): Float32Array;
    tileUris(): string[];
    readonly center: Float64Array;
    readonly elements: string;
    readonly missingGeometry: string | undefined;
    readonly place: FilePlace | undefined;
    readonly solidSizes: string;
    readonly tileset: string;
}

export class ModelSolids {
    free(): void;
    [Symbol.dispose](): void;
    cutAcrossAxis(axis: string, position: number): string;
    cutOnPlane(normal: Float64Array | number[], offset: number): string;
    constructor(sizes: string, positions: Float32Array | number[], indices: Uint32Array | number[]);
}

export function addProperty(source: Uint8Array | number[], express_ids: Uint32Array | number[], set_name: string, name: string, value: any): Uint8Array;

export function changeProperty(source: Uint8Array | number[], express_id: number, key: string, value: any): Uint8Array;

export function deleteElement(source: Uint8Array | number[], express_id: number): Uint8Array;

export function moveElement(source: Uint8Array | number[], express_id: number, x_metres: number, y_metres: number, z_metres: number): Uint8Array;

export function openIfc(source: Uint8Array | number[], on_progress: Function, center_of_other_model?: Float64Array | number[] | null): IfcModel;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly _ZdlPv: (a: number) => void;
    readonly _Znwm: (a: number) => number;
    readonly __wbg_ifcmodel_free: (a: number, b: number) => void;
    readonly __wbg_modelsolids_free: (a: number, b: number) => void;
    readonly addProperty: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: any) => [number, number, number, number];
    readonly changeProperty: (a: number, b: number, c: number, d: number, e: number, f: any) => [number, number, number, number];
    readonly deleteElement: (a: number, b: number, c: number) => [number, number, number, number];
    readonly ifcmodel_center: (a: number) => [number, number];
    readonly ifcmodel_elements: (a: number) => [number, number];
    readonly ifcmodel_missingGeometry: (a: number) => [number, number];
    readonly ifcmodel_place: (a: number) => [number, number, number];
    readonly ifcmodel_solidSizes: (a: number) => [number, number, number, number];
    readonly ifcmodel_takeGlb: (a: number, b: number, c: number) => [number, number];
    readonly ifcmodel_takeSolidIndices: (a: number) => [number, number];
    readonly ifcmodel_takeSolidPositions: (a: number) => [number, number];
    readonly ifcmodel_tileUris: (a: number) => [number, number];
    readonly ifcmodel_tileset: (a: number) => [number, number];
    readonly modelsolids_cutAcrossAxis: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly modelsolids_cutOnPlane: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly modelsolids_new: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly moveElement: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number, number];
    readonly openIfc: (a: number, b: number, c: any, d: number, e: number) => [number, number, number];
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_exn_store: (a: number) => void;
    readonly __externref_table_alloc: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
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
