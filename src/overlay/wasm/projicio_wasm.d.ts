/* tslint:disable */
/* eslint-disable */

export class ApproximationGrid {
    free(): void;
    [Symbol.dispose](): void;
    cell_count(): number;
    convert_coordinates(coordinates: Float64Array | number[]): Float64Array;
    constructor(from: string, to: string, min_x: number, min_y: number, max_x: number, max_y: number, maximum_error: number);
}

export class ChosenOperation {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    get accuracy(): number | undefined;
    set accuracy(value: number | null | undefined);
    get code(): string | undefined;
    set code(value: string | null | undefined);
    is_ballpark: boolean;
    name: string;
    step_codes: string[];
}

export class MissingGrid {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    name: string;
    get url(): string | undefined;
    set url(value: string | null | undefined);
}

export class OperationChoice {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    chosen: ChosenOperation;
    skipped: SkippedOperation[];
}

export class SavedTransform {
    free(): void;
    [Symbol.dispose](): void;
    convert_columns(x: Float64Array, y: Float64Array): void;
    convert_coordinates(coordinates: Float64Array | number[]): Float64Array;
    constructor(saved: string);
}

export class SkippedOperation {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    accuracy: number;
    get code(): string | undefined;
    set code(value: string | null | undefined);
    missing_grids: MissingGrid[];
    name: string;
    step_codes: string[];
}

export function adjustNetwork(input: string): string;

export function compute_traverse(input: string): string;

export function courses_between_points(input: string): string;

export function courses_from_cogo_fields(input: string): string;

export function explain_operation(from: string, to: string, x: number, y: number): OperationChoice;

export function intersect_loci(input: string): string;

export function metres_per_projected_unit(crs: string): number | undefined;

export function missing_grids_at(spec: string, coordinates: Float64Array | number[]): string[];

export function read_description(input: string): string;

export function register_grid(name: string, bytes: Uint8Array | number[]): void;

export function registered_grids(): string[];

export function transform_bounds(from: string, to: string, bounds: Float64Array | number[]): Float64Array;

export function transform_columns(from: string, to: string, x: Float64Array, y: Float64Array): void;

export function transform_coordinates(from: string, to: string, coordinates: Float64Array | number[]): Float64Array;

export function transform_coordinates_without_ballpark(from: string, to: string, coordinates: Float64Array | number[]): Float64Array;

export function transform_jacobians(from: string, to: string, coordinates: Float64Array | number[]): Float64Array;

export function write_description(input: string): string;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_approximationgrid_free: (a: number, b: number) => void;
    readonly __wbg_chosenoperation_free: (a: number, b: number) => void;
    readonly __wbg_get_chosenoperation_accuracy: (a: number) => [number, number];
    readonly __wbg_get_chosenoperation_code: (a: number) => [number, number];
    readonly __wbg_get_chosenoperation_is_ballpark: (a: number) => number;
    readonly __wbg_get_chosenoperation_name: (a: number) => [number, number];
    readonly __wbg_get_chosenoperation_step_codes: (a: number) => [number, number];
    readonly __wbg_get_missinggrid_name: (a: number) => [number, number];
    readonly __wbg_get_missinggrid_url: (a: number) => [number, number];
    readonly __wbg_get_operationchoice_chosen: (a: number) => number;
    readonly __wbg_get_operationchoice_skipped: (a: number) => [number, number];
    readonly __wbg_get_skippedoperation_accuracy: (a: number) => number;
    readonly __wbg_get_skippedoperation_code: (a: number) => [number, number];
    readonly __wbg_get_skippedoperation_missing_grids: (a: number) => [number, number];
    readonly __wbg_get_skippedoperation_name: (a: number) => [number, number];
    readonly __wbg_get_skippedoperation_step_codes: (a: number) => [number, number];
    readonly __wbg_missinggrid_free: (a: number, b: number) => void;
    readonly __wbg_operationchoice_free: (a: number, b: number) => void;
    readonly __wbg_savedtransform_free: (a: number, b: number) => void;
    readonly __wbg_set_chosenoperation_accuracy: (a: number, b: number, c: number) => void;
    readonly __wbg_set_chosenoperation_code: (a: number, b: number, c: number) => void;
    readonly __wbg_set_chosenoperation_is_ballpark: (a: number, b: number) => void;
    readonly __wbg_set_chosenoperation_name: (a: number, b: number, c: number) => void;
    readonly __wbg_set_chosenoperation_step_codes: (a: number, b: number, c: number) => void;
    readonly __wbg_set_missinggrid_name: (a: number, b: number, c: number) => void;
    readonly __wbg_set_missinggrid_url: (a: number, b: number, c: number) => void;
    readonly __wbg_set_operationchoice_chosen: (a: number, b: number) => void;
    readonly __wbg_set_operationchoice_skipped: (a: number, b: number, c: number) => void;
    readonly __wbg_set_skippedoperation_accuracy: (a: number, b: number) => void;
    readonly __wbg_set_skippedoperation_code: (a: number, b: number, c: number) => void;
    readonly __wbg_set_skippedoperation_missing_grids: (a: number, b: number, c: number) => void;
    readonly __wbg_set_skippedoperation_name: (a: number, b: number, c: number) => void;
    readonly __wbg_set_skippedoperation_step_codes: (a: number, b: number, c: number) => void;
    readonly __wbg_skippedoperation_free: (a: number, b: number) => void;
    readonly adjustNetwork: (a: number, b: number) => [number, number, number, number];
    readonly approximationgrid_cell_count: (a: number) => number;
    readonly approximationgrid_convert_coordinates: (a: number, b: number, c: number) => [number, number, number, number];
    readonly approximationgrid_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => [number, number, number];
    readonly compute_traverse: (a: number, b: number) => [number, number, number, number];
    readonly courses_between_points: (a: number, b: number) => [number, number, number, number];
    readonly courses_from_cogo_fields: (a: number, b: number) => [number, number, number, number];
    readonly explain_operation: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly intersect_loci: (a: number, b: number) => [number, number, number, number];
    readonly metres_per_projected_unit: (a: number, b: number) => [number, number, number, number];
    readonly missing_grids_at: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly read_description: (a: number, b: number) => [number, number, number, number];
    readonly register_grid: (a: number, b: number, c: number, d: number) => [number, number];
    readonly registered_grids: () => [number, number];
    readonly savedtransform_convert_columns: (a: number, b: number, c: number, d: any, e: number, f: number, g: any) => [number, number];
    readonly savedtransform_convert_coordinates: (a: number, b: number, c: number) => [number, number, number, number];
    readonly savedtransform_new: (a: number, b: number) => [number, number, number];
    readonly transform_bounds: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number, number];
    readonly transform_columns: (a: number, b: number, c: number, d: number, e: number, f: number, g: any, h: number, i: number, j: any) => [number, number];
    readonly transform_coordinates: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number, number];
    readonly transform_coordinates_without_ballpark: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number, number];
    readonly transform_jacobians: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number, number];
    readonly write_description: (a: number, b: number) => [number, number, number, number];
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __externref_drop_slice: (a: number, b: number) => void;
    readonly __externref_table_alloc: () => number;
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
