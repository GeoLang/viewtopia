import { ReadingCard } from '../../components/ReadingCard';
import { ScanReading } from '../../scanPage/ScanReading';
import { useLocalScanStore } from './localScans';

export function LocalScanReading() {
  const reading = useLocalScanStore((state) => state.reading);
  if (!reading) return null;
  const { name, fractionRead, cancel } = reading;
  return (
    <ReadingCard>
      <ScanReading name={name} fractionRead={fractionRead} onCancel={cancel} />
    </ReadingCard>
  );
}
