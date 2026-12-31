import { NavigationBadge } from '../../components/NavigationBadge';
import { leaveBimMode } from './bimMode';
import { useBimModeStore, type BimNavigation } from './store';

export function navigationHint(navigation: BimNavigation, floorHeight: number | null): string {
  if (navigation === 'orbit') {
    return 'Double-click the model to orbit around that point. Drag to orbit, scroll to zoom.';
  }
  if (floorHeight === null) return 'Click a floor to stand on it. Drag to look.';
  return 'W A S D or the arrow keys walk. Walls stop you, and steps up to 30 cm carry you up. Drag to look. Click a floor to stand there.';
}

export function BimModeBadge() {
  const session = useBimModeStore((state) => state.session);
  const navigation = useBimModeStore((state) => state.navigation);
  const floorHeight = useBimModeStore((state) => state.floorHeight);
  const notice = useBimModeStore((state) => state.notice);
  if (!session) return null;
  return (
    <NavigationBadge
      testIds={{ badge: 'bim-mode-badge', hint: 'bim-navigation-hint', notice: 'bim-notice' }}
      title={`BIM mode: ${session.model.name}`}
      hint={navigationHint(navigation, floorHeight)}
      notice={notice}
      onLeave={leaveBimMode}
    />
  );
}
