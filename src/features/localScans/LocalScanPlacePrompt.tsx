import { Paper } from '@mantine/core';
import { PlacePanel } from '../../scanPage/PlacePanel';
import { cancelPlacing, changeScanToPlace, placeLocalScan, useLocalScanStore } from './localScans';

export function LocalScanPlacePrompt() {
  const scanToPlace = useLocalScanStore((state) => state.scanToPlace);
  if (!scanToPlace) return null;
  const { choices, chosen, failure, isPlacing } = scanToPlace;
  return (
    <Paper
      pos="absolute"
      bottom={64}
      left={16}
      w={280}
      maw="calc(100vw - 32px)"
      mah="60vh"
      p="sm"
      withBorder
      style={{ zIndex: 5, overflowY: 'auto' }}
    >
      <PlacePanel
        choices={choices}
        chosen={chosen}
        onChoose={(choice) => changeScanToPlace({ chosen: choice })}
        failure={failure}
        busy={isPlacing}
        onPlace={(epsgCode) => void placeLocalScan(epsgCode)}
        onCancel={cancelPlacing}
      />
    </Paper>
  );
}
