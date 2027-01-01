import { HAS_SERVER } from '../../../lib/deployment';
import { readAccount } from '../../auth/accountApi';
import { useAuthStore } from '../../auth/store';
import { showRaster } from '../../rasterTools/browser/browserRun';
import { computedSurface } from '../../rasterTools/browser/toolWorkers';
import { startSurface, type SurfaceRequest } from '../../rasterTools/rasterOps';
import { followRun, useRasterOpRunStore } from '../../rasterTools/runStore';
import { OverBrowserLimit } from './browserLimits';

// null when the server takes the run
async function serverProblem(): Promise<string | null> {
  if (!HAS_SERVER) return '';
  if (useAuthStore.getState().token === null) return ' Sign in to compute it on the server.';
  const { role } = await readAccount();
  return role === 'viewer' ? ' To compute it on the server, your account needs the editor role.' : null;
}

async function followOnServer(request: SurfaceRequest, { message, finestCellSize }: OverBrowserLimit): Promise<void> {
  const problem = await serverProblem().catch((failure: Error) => ` ${failure.message}`);
  if (problem === null) return followRun(() => startSurface(request));
  useRasterOpRunStore.setState({ run: { phase: 'failed', reason: message + problem, finestCellSize } });
}

export async function followSurface(request: SurfaceRequest): Promise<void> {
  const { setState } = useRasterOpRunStore;
  setState({ run: { phase: 'computing' } });
  try {
    const answer = await computedSurface(request);
    if (!answer) setState({ run: { phase: 'cancelled' } });
    else setState({ run: { phase: 'computed', name: request.name, ...(await showRaster(answer, 'surface', request.name)) } });
  } catch (failure) {
    if (failure instanceof OverBrowserLimit) return followOnServer(request, failure);
    const reason = failure instanceof Error ? failure.message : String(failure);
    setState({ run: { phase: 'failed', reason, finestCellSize: null } });
  }
}
