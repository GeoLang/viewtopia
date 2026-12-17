/* @ts-self-types="./terrano_wasm.d.ts" */

/**
 * @param {Float64Array} a
 * @param {Float64Array} b
 * @param {number} width
 * @param {number} height
 * @param {number} cell_size
 * @param {number} nodata
 * @param {string} op
 * @returns {Float64Array}
 */
export function applyBinary(a, b, width, height, cell_size, nodata, op) {
    const ptr0 = passArrayF64ToWasm0(a, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passArrayF64ToWasm0(b, wasm.__wbindgen_malloc);
    const len1 = WASM_VECTOR_LEN;
    const ptr2 = passStringToWasm0(op, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len2 = WASM_VECTOR_LEN;
    const ret = wasm.applyBinary(ptr0, len0, ptr1, len1, width, height, cell_size, nodata, ptr2, len2);
    if (ret[3]) {
        throw takeFromExternrefTable0(ret[2]);
    }
    var v4 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v4;
}

/**
 * @param {Float64Array} data
 * @param {number} width
 * @param {number} height
 * @param {number} cell_size
 * @param {number} nodata
 * @param {string} op
 * @param {number} operand
 * @returns {Float64Array}
 */
export function applyUnary(data, width, height, cell_size, nodata, op, operand) {
    const ptr0 = passArrayF64ToWasm0(data, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passStringToWasm0(op, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len1 = WASM_VECTOR_LEN;
    const ret = wasm.applyUnary(ptr0, len0, width, height, cell_size, nodata, ptr1, len1, operand);
    if (ret[3]) {
        throw takeFromExternrefTable0(ret[2]);
    }
    var v3 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v3;
}

/**
 * @param {Float64Array} data
 * @param {number} width
 * @param {number} height
 * @param {number} cell_size_x
 * @param {number} cell_size_y
 * @param {number} nodata
 * @returns {Float64Array}
 */
export function aspect(data, width, height, cell_size_x, cell_size_y, nodata) {
    const ptr0 = passArrayF64ToWasm0(data, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.aspect(ptr0, len0, width, height, cell_size_x, cell_size_y, nodata);
    if (ret[3]) {
        throw takeFromExternrefTable0(ret[2]);
    }
    var v2 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v2;
}

/**
 * @param {Float64Array} data
 * @param {number} width
 * @param {number} height
 * @param {number} cell_size
 * @param {number} nodata
 * @param {number} interval
 * @param {number} base
 * @returns {Float64Array}
 */
export function contours(data, width, height, cell_size, nodata, interval, base) {
    const ptr0 = passArrayF64ToWasm0(data, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.contours(ptr0, len0, width, height, cell_size, nodata, interval, base);
    if (ret[3]) {
        throw takeFromExternrefTable0(ret[2]);
    }
    var v2 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v2;
}

/**
 * @param {Float64Array} data
 * @param {number} width
 * @param {number} height
 * @param {number} cell_size
 * @param {number} nodata
 * @returns {Float64Array}
 */
export function fillSinks(data, width, height, cell_size, nodata) {
    const ptr0 = passArrayF64ToWasm0(data, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.fillSinks(ptr0, len0, width, height, cell_size, nodata);
    if (ret[3]) {
        throw takeFromExternrefTable0(ret[2]);
    }
    var v2 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v2;
}

/**
 * Windows are measured in cells, so this one takes no cell size.
 * @param {Float64Array} data
 * @param {number} width
 * @param {number} height
 * @param {number} nodata
 * @param {number} radius
 * @param {string} shape
 * @param {string} stat
 * @returns {Float64Array}
 */
export function focalStats(data, width, height, nodata, radius, shape, stat) {
    const ptr0 = passArrayF64ToWasm0(data, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passStringToWasm0(shape, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len1 = WASM_VECTOR_LEN;
    const ptr2 = passStringToWasm0(stat, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len2 = WASM_VECTOR_LEN;
    const ret = wasm.focalStats(ptr0, len0, width, height, nodata, radius, ptr1, len1, ptr2, len2);
    if (ret[3]) {
        throw takeFromExternrefTable0(ret[2]);
    }
    var v4 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v4;
}

/**
 * @param {Float64Array} data
 * @param {number} width
 * @param {number} height
 * @param {number} cell_size_x
 * @param {number} cell_size_y
 * @param {number} nodata
 * @param {number} azimuth
 * @param {number} altitude
 * @returns {Float64Array}
 */
export function hillshade(data, width, height, cell_size_x, cell_size_y, nodata, azimuth, altitude) {
    const ptr0 = passArrayF64ToWasm0(data, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.hillshade(ptr0, len0, width, height, cell_size_x, cell_size_y, nodata, azimuth, altitude);
    if (ret[3]) {
        throw takeFromExternrefTable0(ret[2]);
    }
    var v2 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v2;
}

/**
 * (a - b) / (a + b), the NDVI/NDWI family, composed from the same binary ops
 * a calculator would use so nodata and zero-sum cells behave identically.
 * @param {Float64Array} a
 * @param {Float64Array} b
 * @param {number} width
 * @param {number} height
 * @param {number} cell_size
 * @param {number} nodata
 * @returns {Float64Array}
 */
export function normalizedDifference(a, b, width, height, cell_size, nodata) {
    const ptr0 = passArrayF64ToWasm0(a, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passArrayF64ToWasm0(b, wasm.__wbindgen_malloc);
    const len1 = WASM_VECTOR_LEN;
    const ret = wasm.normalizedDifference(ptr0, len0, ptr1, len1, width, height, cell_size, nodata);
    if (ret[3]) {
        throw takeFromExternrefTable0(ret[2]);
    }
    var v3 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v3;
}

/**
 * @param {Float64Array} data
 * @param {number} width
 * @param {number} height
 * @param {number} cell_size
 * @param {number} nodata
 * @returns {Float64Array}
 */
export function polygonize(data, width, height, cell_size, nodata) {
    const ptr0 = passArrayF64ToWasm0(data, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.polygonize(ptr0, len0, width, height, cell_size, nodata);
    if (ret[3]) {
        throw takeFromExternrefTable0(ret[2]);
    }
    var v2 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v2;
}

/**
 * `polygons` uses the same encoding `polygonize` returns, in the north-up
 * coordinates of `bbox` (xmin, ymin, xmax, ymax).
 * @param {Float64Array} polygons
 * @param {number} width
 * @param {number} height
 * @param {Float64Array} bbox
 * @param {number} cell_size
 * @param {number} nodata
 * @returns {Float64Array}
 */
export function rasterize(polygons, width, height, bbox, cell_size, nodata) {
    const ptr0 = passArrayF64ToWasm0(polygons, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passArrayF64ToWasm0(bbox, wasm.__wbindgen_malloc);
    const len1 = WASM_VECTOR_LEN;
    const ret = wasm.rasterize(ptr0, len0, width, height, ptr1, len1, cell_size, nodata);
    if (ret[3]) {
        throw takeFromExternrefTable0(ret[2]);
    }
    var v3 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v3;
}

/**
 * `classes` is flat (min_inclusive, max_exclusive, new_value) triples.
 * @param {Float64Array} data
 * @param {number} width
 * @param {number} height
 * @param {number} cell_size
 * @param {number} nodata
 * @param {Float64Array} classes
 * @returns {Float64Array}
 */
export function reclassify(data, width, height, cell_size, nodata, classes) {
    const ptr0 = passArrayF64ToWasm0(data, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passArrayF64ToWasm0(classes, wasm.__wbindgen_malloc);
    const len1 = WASM_VECTOR_LEN;
    const ret = wasm.reclassify(ptr0, len0, width, height, cell_size, nodata, ptr1, len1);
    if (ret[3]) {
        throw takeFromExternrefTable0(ret[2]);
    }
    var v3 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v3;
}

/**
 * @param {Float64Array} data
 * @param {number} width
 * @param {number} height
 * @param {number} cell_size_x
 * @param {number} cell_size_y
 * @param {number} nodata
 * @returns {Float64Array}
 */
export function slope(data, width, height, cell_size_x, cell_size_y, nodata) {
    const ptr0 = passArrayF64ToWasm0(data, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.slope(ptr0, len0, width, height, cell_size_x, cell_size_y, nodata);
    if (ret[3]) {
        throw takeFromExternrefTable0(ret[2]);
    }
    var v2 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v2;
}

/**
 * Encode a raster as a Cloud Optimized GeoTIFF, returning the file bytes.
 *
 * `overview_levels` of 0 writes no pyramid. `sample_format` is one of
 * "u8", "i8", "u16", "i16", "u32", "i32", "f32", "f64": an 8-bit image sent
 * back as "f64" costs eight times the bytes it needs. On an integer format
 * `nodata` is an ordinary sample value set aside to mean absent, so it has
 * to be whole and inside that format's range.
 * @param {Float64Array} data
 * @param {number} width
 * @param {number} height
 * @param {number} nodata
 * @param {number} epsg
 * @param {number} origin_x
 * @param {number} origin_y
 * @param {number} pixel_width
 * @param {number} pixel_height
 * @param {number} tile_size
 * @param {number} overview_levels
 * @param {boolean} deflate
 * @param {string} sample_format
 * @returns {Uint8Array}
 */
export function writeCog(data, width, height, nodata, epsg, origin_x, origin_y, pixel_width, pixel_height, tile_size, overview_levels, deflate, sample_format) {
    const ptr0 = passArrayF64ToWasm0(data, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passStringToWasm0(sample_format, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len1 = WASM_VECTOR_LEN;
    const ret = wasm.writeCog(ptr0, len0, width, height, nodata, epsg, origin_x, origin_y, pixel_width, pixel_height, tile_size, overview_levels, deflate, ptr1, len1);
    if (ret[3]) {
        throw takeFromExternrefTable0(ret[2]);
    }
    var v3 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
    return v3;
}

/**
 * Encode a multi-band raster as a pixel-interleaved COG, returning the file
 * bytes.
 *
 * `data` holds the bands end to end, each `width * height` long, so band `b`
 * starts at `b * width * height`. Every other argument means what it does in
 * `writeCog`, which is this function at one band.
 * @param {Float64Array} data
 * @param {number} band_count
 * @param {number} width
 * @param {number} height
 * @param {number} nodata
 * @param {number} epsg
 * @param {number} origin_x
 * @param {number} origin_y
 * @param {number} pixel_width
 * @param {number} pixel_height
 * @param {number} tile_size
 * @param {number} overview_levels
 * @param {boolean} deflate
 * @param {string} sample_format
 * @returns {Uint8Array}
 */
export function writeCogBands(data, band_count, width, height, nodata, epsg, origin_x, origin_y, pixel_width, pixel_height, tile_size, overview_levels, deflate, sample_format) {
    const ptr0 = passArrayF64ToWasm0(data, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passStringToWasm0(sample_format, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len1 = WASM_VECTOR_LEN;
    const ret = wasm.writeCogBands(ptr0, len0, band_count, width, height, nodata, epsg, origin_x, origin_y, pixel_width, pixel_height, tile_size, overview_levels, deflate, ptr1, len1);
    if (ret[3]) {
        throw takeFromExternrefTable0(ret[2]);
    }
    var v3 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
    return v3;
}

/**
 * Rows come back flat as [zone, count, min, max, mean, sum, std, median].
 * @param {Float64Array} values
 * @param {Float64Array} zones
 * @param {number} width
 * @param {number} height
 * @param {number} cell_size
 * @param {number} nodata
 * @returns {Float64Array}
 */
export function zonalStats(values, zones, width, height, cell_size, nodata) {
    const ptr0 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passArrayF64ToWasm0(zones, wasm.__wbindgen_malloc);
    const len1 = WASM_VECTOR_LEN;
    const ret = wasm.zonalStats(ptr0, len0, ptr1, len1, width, height, cell_size, nodata);
    if (ret[3]) {
        throw takeFromExternrefTable0(ret[2]);
    }
    var v3 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v3;
}
function __wbg_get_imports() {
    const import0 = {
        __proto__: null,
        __wbg_Error_ef53bc310eb298a0: function(arg0, arg1) {
            const ret = Error(getStringFromWasm0(arg0, arg1));
            return ret;
        },
        __wbindgen_init_externref_table: function() {
            const table = wasm.__wbindgen_externrefs;
            const offset = table.grow(4);
            table.set(0, undefined);
            table.set(offset + 0, undefined);
            table.set(offset + 1, null);
            table.set(offset + 2, true);
            table.set(offset + 3, false);
        },
    };
    return {
        __proto__: null,
        "./terrano_wasm_bg.js": import0,
    };
}

function getArrayF64FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getFloat64ArrayMemory0().subarray(ptr / 8, ptr / 8 + len);
}

function getArrayU8FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getUint8ArrayMemory0().subarray(ptr / 1, ptr / 1 + len);
}

let cachedFloat64ArrayMemory0 = null;
function getFloat64ArrayMemory0() {
    if (cachedFloat64ArrayMemory0 === null || cachedFloat64ArrayMemory0.byteLength === 0) {
        cachedFloat64ArrayMemory0 = new Float64Array(wasm.memory.buffer);
    }
    return cachedFloat64ArrayMemory0;
}

function getStringFromWasm0(ptr, len) {
    return decodeText(ptr >>> 0, len);
}

let cachedUint8ArrayMemory0 = null;
function getUint8ArrayMemory0() {
    if (cachedUint8ArrayMemory0 === null || cachedUint8ArrayMemory0.byteLength === 0) {
        cachedUint8ArrayMemory0 = new Uint8Array(wasm.memory.buffer);
    }
    return cachedUint8ArrayMemory0;
}

function passArrayF64ToWasm0(arg, malloc) {
    const ptr = malloc(arg.length * 8, 8) >>> 0;
    getFloat64ArrayMemory0().set(arg, ptr / 8);
    WASM_VECTOR_LEN = arg.length;
    return ptr;
}

function passStringToWasm0(arg, malloc, realloc) {
    if (realloc === undefined) {
        const buf = cachedTextEncoder.encode(arg);
        const ptr = malloc(buf.length, 1) >>> 0;
        getUint8ArrayMemory0().subarray(ptr, ptr + buf.length).set(buf);
        WASM_VECTOR_LEN = buf.length;
        return ptr;
    }

    let len = arg.length;
    let ptr = malloc(len, 1) >>> 0;

    const mem = getUint8ArrayMemory0();

    let offset = 0;

    for (; offset < len; offset++) {
        const code = arg.charCodeAt(offset);
        if (code > 0x7F) break;
        mem[ptr + offset] = code;
    }
    if (offset !== len) {
        if (offset !== 0) {
            arg = arg.slice(offset);
        }
        ptr = realloc(ptr, len, len = offset + arg.length * 3, 1) >>> 0;
        const view = getUint8ArrayMemory0().subarray(ptr + offset, ptr + len);
        const ret = cachedTextEncoder.encodeInto(arg, view);

        offset += ret.written;
        ptr = realloc(ptr, len, offset, 1) >>> 0;
    }

    WASM_VECTOR_LEN = offset;
    return ptr;
}

function takeFromExternrefTable0(idx) {
    const value = wasm.__wbindgen_externrefs.get(idx);
    wasm.__externref_table_dealloc(idx);
    return value;
}

let cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true, fatal: true });
cachedTextDecoder.decode();
const MAX_SAFARI_DECODE_BYTES = 2146435072;
let numBytesDecoded = 0;
function decodeText(ptr, len) {
    numBytesDecoded += len;
    if (numBytesDecoded >= MAX_SAFARI_DECODE_BYTES) {
        cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true, fatal: true });
        cachedTextDecoder.decode();
        numBytesDecoded = len;
    }
    return cachedTextDecoder.decode(getUint8ArrayMemory0().subarray(ptr, ptr + len));
}

const cachedTextEncoder = new TextEncoder();

if (!('encodeInto' in cachedTextEncoder)) {
    cachedTextEncoder.encodeInto = function (arg, view) {
        const buf = cachedTextEncoder.encode(arg);
        view.set(buf);
        return {
            read: arg.length,
            written: buf.length
        };
    };
}

let WASM_VECTOR_LEN = 0;

let wasmModule, wasmInstance, wasm;
function __wbg_finalize_init(instance, module) {
    wasmInstance = instance;
    wasm = instance.exports;
    wasmModule = module;
    cachedFloat64ArrayMemory0 = null;
    cachedUint8ArrayMemory0 = null;
    wasm.__wbindgen_start();
    return wasm;
}

async function __wbg_load(module, imports) {
    if (typeof Response === 'function' && module instanceof Response) {
        if (typeof WebAssembly.instantiateStreaming === 'function') {
            try {
                return await WebAssembly.instantiateStreaming(module, imports);
            } catch (e) {
                const validResponse = module.ok && expectedResponseType(module.type);

                if (validResponse && module.headers.get('Content-Type') !== 'application/wasm') {
                    console.warn("`WebAssembly.instantiateStreaming` failed because your server does not serve Wasm with `application/wasm` MIME type. Falling back to `WebAssembly.instantiate` which is slower. Original error:\n", e);

                } else { throw e; }
            }
        }

        const bytes = await module.arrayBuffer();
        return await WebAssembly.instantiate(bytes, imports);
    } else {
        const instance = await WebAssembly.instantiate(module, imports);

        if (instance instanceof WebAssembly.Instance) {
            return { instance, module };
        } else {
            return instance;
        }
    }

    function expectedResponseType(type) {
        switch (type) {
            case 'basic': case 'cors': case 'default': return true;
        }
        return false;
    }
}

function initSync(module) {
    if (wasm !== undefined) return wasm;


    if (module !== undefined) {
        if (Object.getPrototypeOf(module) === Object.prototype) {
            ({module} = module)
        } else {
            console.warn('using deprecated parameters for `initSync()`; pass a single object instead')
        }
    }

    const imports = __wbg_get_imports();
    if (!(module instanceof WebAssembly.Module)) {
        module = new WebAssembly.Module(module);
    }
    const instance = new WebAssembly.Instance(module, imports);
    return __wbg_finalize_init(instance, module);
}

async function __wbg_init(module_or_path) {
    if (wasm !== undefined) return wasm;


    if (module_or_path !== undefined) {
        if (Object.getPrototypeOf(module_or_path) === Object.prototype) {
            ({module_or_path} = module_or_path)
        } else {
            console.warn('using deprecated parameters for the initialization function; pass a single object instead')
        }
    }

    if (module_or_path === undefined) {
        module_or_path = new URL('terrano_wasm_bg.wasm', import.meta.url);
    }
    const imports = __wbg_get_imports();

    if (typeof module_or_path === 'string' || (typeof Request === 'function' && module_or_path instanceof Request) || (typeof URL === 'function' && module_or_path instanceof URL)) {
        module_or_path = fetch(module_or_path);
    }

    const { instance, module } = await __wbg_load(await module_or_path, imports);

    return __wbg_finalize_init(instance, module);
}

export { initSync, __wbg_init as default };
