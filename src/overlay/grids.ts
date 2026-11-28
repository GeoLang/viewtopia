import { missing_grids, register_grid } from './wasm/projicio_wasm';

/**
 * Datum shift grids, fetched when a transform turns out to need one.
 *
 * Registration lasts for the life of the page.
 */

const GRID_URL_PREFIX = '/grids/';

export class GridsUnavailableError extends Error {
  readonly gridsTried: string[];

  constructor(gridsTried: string[], transformError: unknown) {
    const reason = transformError instanceof Error ? transformError.message : String(transformError);
    super(
      `${reason}, and none of the datum shift grids its operations use could be loaded: tried ` +
        `${gridsTried.join(', ')} under ${GRID_URL_PREFIX}. supply the one covering this area ` +
        'as a .gsb sidecar alongside the .prj, under its name in that list',
    );
    this.name = 'GridsUnavailableError';
    this.gridsTried = gridsTried;
  }
}

const attempts = new Map<string, Promise<boolean>>();

async function fetchAndRegister(name: string): Promise<boolean> {
  const response = await fetch(`${GRID_URL_PREFIX}${name}`);
  if (!response.ok) {
    return false;
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  try {
    register_grid(name, bytes);
  } catch {
    return false;
  }
  return true;
}

function attemptOnce(name: string): Promise<boolean> {
  let attempt = attempts.get(name);
  if (!attempt) {
    attempt = fetchAndRegister(name).catch(() => false);
    attempts.set(name, attempt);
  }
  return attempt;
}

/**
 * Register a grid the spec is missing, so the caller can retry the transform.
 *
 * Returns once one is registered. Rethrows `transformError` when the spec needs no
 * grid at all, and throws {@link GridsUnavailableError} when every alternative failed.
 */
export async function registerMissingGrids(spec: string, transformError: unknown): Promise<void> {
  const missing = missing_grids(spec);
  if (missing.length === 0) {
    throw transformError;
  }
  for (const name of missing) {
    if (await attemptOnce(name)) {
      return;
    }
  }
  throw new GridsUnavailableError(missing, transformError);
}
