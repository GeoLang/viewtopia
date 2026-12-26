import { useRef, useState } from 'react';
import { Button, FileButton, Group, Stack, Text } from '@mantine/core';
import { saveDownloadedFile } from '../coordination/api';
import { carbonFactorsCsv, carbonFactorsFrom, readCarbonFactors, saveCarbonFactors } from './carbonFactors';

export function ModelCarbonFactors({
  assetId,
  onSaved,
  onError,
  clearError,
}: {
  assetId: string;
  onSaved: () => Promise<void>;
  onError: (failure: unknown) => void;
  clearError: () => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const resetFileInput = useRef<() => void>(null);

  const download = async () => {
    clearError();
    try {
      const csv = carbonFactorsCsv(await readCarbonFactors(assetId));
      saveDownloadedFile({ name: 'carbon-factors.csv', blob: new Blob([csv], { type: 'text/csv' }) });
    } catch (failure) {
      onError(failure);
    }
  };

  const upload = async (file: File | null) => {
    // browsers fire no change event when the file already in the input is picked again
    resetFileInput.current?.();
    if (!file) return;
    clearError();
    setNotice(null);
    setUploading(true);
    try {
      const current = await readCarbonFactors(assetId);
      const factors = carbonFactorsFrom(await file.text(), current);
      await saveCarbonFactors(assetId, factors);
      const withFactor = new Set(factors.map(({ material }) => material));
      const covered = current.materials.filter(({ material }) => withFactor.has(material)).length;
      setNotice(`${covered} of the ${current.materials.length} materials in this version have a carbon factor.`);
      await onSaved();
    } catch (failure) {
      onError(failure);
    } finally {
      setUploading(false);
    }
  };

  return (
    <Stack gap={4} data-testid="carbon-factors">
      <Group gap={4}>
        <Button size="compact-xs" variant="light" color="violet" onClick={() => void download()}>
          Download carbon factors
        </Button>
        <FileButton onChange={(file) => void upload(file)} accept=".csv" resetRef={resetFileInput}>
          {(props) => (
            <Button {...props} size="compact-xs" variant="light" color="violet" loading={uploading}>
              Upload carbon factors
            </Button>
          )}
        </FileButton>
      </Group>
      <Text size="xs" c="dimmed">
        The CSV lists the materials of this model. Fill in kg CO₂e per cubic metre and upload it. It replaces the saved
        factors.
      </Text>
      {notice && (
        <Text size="xs" data-testid="carbon-factors-notice">
          {notice}
        </Text>
      )}
    </Stack>
  );
}
