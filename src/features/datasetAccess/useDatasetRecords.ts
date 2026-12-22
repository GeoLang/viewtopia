import { useEffect, useState } from 'react';
import { type DatasetRecord, fetchDatasets } from '../../lib/branchFeatures';
import { PtolemyRequestError } from '../../projects/api';
import { useAuthStore } from '../auth/store';

interface DatasetRecords {
  /** null until ptolemy has answered */
  readable: DatasetRecord[] | null;
  failed: boolean;
}

interface Answer extends DatasetRecords {
  datasets: string;
  token: string | null;
}

export function useDatasetRecords(datasetIds: string[]): DatasetRecords {
  const token = useAuthStore((s) => s.token);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const datasets = [...new Set(datasetIds)].sort().join();

  useEffect(() => {
    if (!datasets) return;
    let current = true;
    fetchDatasets()
      .then((readable) => {
        if (current) setAnswer({ datasets, token, readable, failed: false });
      })
      .catch((failure: unknown) => {
        if (!(failure instanceof PtolemyRequestError)) throw failure;
        console.warn('could not read the datasets of the map', failure);
        if (current) setAnswer({ datasets, token, readable: null, failed: true });
      });
    return () => {
      current = false;
    };
  }, [datasets, token]);

  if (answer?.datasets !== datasets || answer.token !== token) return { readable: null, failed: false };
  return answer;
}
