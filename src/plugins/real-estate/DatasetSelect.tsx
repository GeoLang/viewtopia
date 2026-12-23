import { useCallback, useEffect, useRef, useState } from 'react';
import { Select } from '@mantine/core';
import {
  type CreditedBranch,
  type DatasetRecord,
  fetchBranchDataset,
} from '../../lib/branchFeatures';
import { fetchDefaultBranch } from '../../lib/realEstate';
import { useProjectsStore } from '../../projects/projectsStore';
import type { PluginSettingsContext } from '../sdk';

async function fetchSavedBranch(branchId: string): Promise<CreditedBranch> {
  return { id: branchId, ...(await fetchBranchDataset(branchId)) };
}

async function fetchChosenBranch(datasetId: string): Promise<CreditedBranch> {
  const branch = await fetchDefaultBranch(datasetId);
  if (!branch) throw new Error('This dataset has no branch.');
  return branch;
}

export function useChosenBranch(settings: PluginSettingsContext, settingKey: string) {
  const [savedBranchId] = useState(() => settings.get<string>(settingKey, ''));
  const [branch, setBranch] = useState<CreditedBranch | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const latestRequest = useRef<Promise<CreditedBranch> | null>(null);

  const load = useCallback(
    async (
      request: Promise<CreditedBranch>,
      onLoaded?: (loaded: CreditedBranch) => void,
    ) => {
      latestRequest.current = request;
      try {
        const loaded = await request;
        if (latestRequest.current !== request) return;
        setBranch(loaded);
        setProblem(null);
        onLoaded?.(loaded);
      } catch (error) {
        if (latestRequest.current !== request) return;
        setProblem(error instanceof Error ? error.message : String(error));
      }
    },
    [],
  );

  useEffect(() => {
    if (savedBranchId) void load(fetchSavedBranch(savedBranchId));
  }, [savedBranchId, load]);

  const choose = (datasetId: string, onChosen: () => void) =>
    load(fetchChosenBranch(datasetId), (chosen) => {
      settings.set(settingKey, chosen.id);
      onChosen();
    });

  return { branch, problem, choose };
}

function datasetOptions(datasets: DatasetRecord[], projectId: string | null) {
  const option = (dataset: DatasetRecord) => {
    // ptolemy accepts the same dataset name from each creator
    const isNameRepeated = datasets.some(
      ({ id, name }) => name === dataset.name && id !== dataset.id,
    );
    return {
      value: dataset.id,
      label: isNameRepeated ? `${dataset.name} (${dataset.created_by})` : dataset.name,
    };
  };
  const isAttached = (dataset: DatasetRecord) =>
    projectId !== null && dataset.project_id === projectId;
  return [
    { group: 'This project', items: datasets.filter(isAttached).map(option) },
    {
      group: 'Other datasets',
      items: datasets.filter((dataset) => !isAttached(dataset)).map(option),
    },
  ].filter(({ items }) => items.length > 0);
}

interface DatasetSelectProps {
  label: string;
  datasets: DatasetRecord[];
  datasetId: string | null;
  problem: string | null;
  onChoose: (datasetId: string) => void;
}

export function DatasetSelect({
  label,
  datasets,
  datasetId,
  problem,
  onChoose,
}: DatasetSelectProps) {
  const activeProjectId = useProjectsStore((state) => state.activeProjectId);
  return (
    <Select
      size="xs"
      my="xs"
      label={label}
      placeholder="Pick a dataset"
      data={datasetOptions(datasets, activeProjectId)}
      value={datasetId}
      onChange={(chosenId) => chosenId && onChoose(chosenId)}
      allowDeselect={false}
      searchable
      error={problem}
    />
  );
}
