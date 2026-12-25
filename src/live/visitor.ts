import { isEmbedRequested } from '../lib/embedMode';
import { useViewOnlyLive } from './liveStore';

export function useMapVisitor(): boolean {
  const viewOnly = useViewOnlyLive();
  return viewOnly || isEmbedRequested();
}
