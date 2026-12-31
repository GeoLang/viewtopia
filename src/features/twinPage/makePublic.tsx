import { Text } from '@mantine/core';
import { modals } from '@mantine/modals';
import { fetchDatasetContents, makeDatasetPublic, type DatasetContents } from '../../lib/branchFeatures';
import { makeAssetPublic } from '../../lib/tiletopiaAssets';
import { PtolemyRequestError } from '../../projects/api';
import type { ClosedSource } from './visitorCheck';

const NO_ACCESS = [403, 404];

const counted = (count: number, one: string, many: string) => (count === 0 ? [] : [`${count.toLocaleString('en')} ${count === 1 ? one : many}`]);

function listed(parts: string[]): string {
  return parts.length < 2 ? parts.join() : `${parts.slice(0, -1).join(', ')} and ${parts.slice(-1)}`;
}

export function datasetOpens({ branches, versions, attachments, columns }: DatasetContents): string {
  return listed([
    ...counted(branches, 'branch', 'branches'),
    ...counted(versions, 'saved version with its author', 'saved versions with their authors'),
    ...counted(attachments, 'attached file', 'attached files'),
    ...counted(columns, 'column', 'columns'),
  ]);
}

async function questionAbout(name: string, source: ClosedSource): Promise<string> {
  if (source.kind === 'asset') {
    return `Everyone can then open ${name} without an account. For a building model that includes the properties of its elements, its quantities, clash tests and schedule.`;
  }
  const contents = await fetchDatasetContents(source.dataset_id).catch((failure: unknown) => {
    const isRefused = failure instanceof PtolemyRequestError && NO_ACCESS.includes(failure.status);
    throw isRefused ? new Error('Only an administrator of the dataset can make it public.') : failure;
  });
  return `Everyone can then read all of ${name} without an account: ${datasetOpens(contents)}. A filter or a list of shown columns hides nothing.`;
}

export async function askToMakePublic(name: string, source: ClosedSource): Promise<boolean> {
  const question = await questionAbout(name, source);
  const isConfirmed = await new Promise<boolean>((resolve) => {
    modals.openConfirmModal({
      title: `Make ${name} public?`,
      children: <Text size="sm">{question}</Text>,
      labels: { confirm: 'Make public', cancel: 'Cancel' },
      confirmProps: { color: 'red' },
      onConfirm: () => resolve(true),
      onCancel: () => resolve(false),
    });
  });
  if (!isConfirmed) return false;
  await (source.kind === 'asset' ? makeAssetPublic(source.asset_id) : makeDatasetPublic(source.dataset_id));
  return true;
}
