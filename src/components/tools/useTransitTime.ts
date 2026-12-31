import { useEffect, useState } from 'react';
import { HAS_SERVER } from '../../lib/deployment';
import { localTimeIn, transitService, type TransitService } from '../../lib/transit';

export function useTransitTime() {
  const [transit, setTransit] = useState<TransitService | null>(null);
  const [time, setTime] = useState('');
  const timeZone = transit?.timeZone;

  useEffect(() => {
    if (HAS_SERVER) void transitService().then(setTransit);
  }, []);

  useEffect(() => {
    if (timeZone) setTime(localTimeIn(timeZone));
  }, [timeZone]);

  const retryAfterProblem = async () => {
    if (transit?.problem) setTransit((await transitService()) ?? transit);
  };

  return { transit, time, setTime, retryAfterProblem };
}
