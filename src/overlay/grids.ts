import { register_grid } from './wasm/projicio_wasm';

/**
 * Datum shift grids, fetched when a transform turns out to need one.
 *
 * Registration lasts for the life of the page.
 */

const GRID_URL_PREFIX = `${import.meta.env.BASE_URL}grids/`;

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

export async function registerFirstLoadableGrid(
  names: string[],
  transformError: unknown,
): Promise<void> {
  for (const name of names) {
    if (await attemptOnce(name)) {
      return;
    }
  }
  throw new GridsUnavailableError(names, transformError);
}
