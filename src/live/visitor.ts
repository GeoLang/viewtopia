import { isEmbedRequested } from '../lib/embedMode';
import { twinPageAddress } from '../lib/twinPageAddress';
import { useViewOnlyLive } from './liveStore';

export function useViewOnly(): boolean {
  const viewOnlyLive = useViewOnlyLive();
  return viewOnlyLive || twinPageAddress() !== null;
}

export function useMapVisitor(): boolean {
  const viewOnly = useViewOnly();
  return viewOnly || isEmbedRequested();
}
