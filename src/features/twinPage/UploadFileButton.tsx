import { useState } from 'react';
import { Button, FileButton, Group, Text } from '@mantine/core';
import { IconFileUpload } from '@tabler/icons-react';
import { FILE_KINDS, uploadCatalogueFile } from './catalogueFiles';
import type { FileFormat, FileSource } from './content';

interface UploadFileButtonProps {
  projectId: string;
  label: string;
  formats: readonly FileFormat[];
  onUploaded: (source: FileSource, file: File) => Promise<string>;
}

export function UploadFileButton({ projectId, label, formats, onUploaded }: UploadFileButtonProps) {
  const [isUploading, setIsUploading] = useState(false);
  const [status, setStatus] = useState<{ text: string; hasFailed: boolean } | null>(null);

  const upload = async (file: File | null) => {
    if (!file) return;
    setStatus(null);
    setIsUploading(true);
    try {
      const source = await uploadCatalogueFile(projectId, file, formats);
      setStatus({ text: await onUploaded(source, file), hasFailed: false });
    } catch (failure) {
      setStatus({ text: failure instanceof Error ? failure.message : String(failure), hasFailed: true });
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <>
      <Group>
        <FileButton onChange={(file) => void upload(file)} accept={formats.flatMap((format) => FILE_KINDS[format].extensions).join()}>
          {(props) => (
            <Button {...props} size="xs" variant="default" leftSection={<IconFileUpload size={14} />} loading={isUploading}>
              {label}
            </Button>
          )}
        </FileButton>
      </Group>
      {status && (
        <Text size="xs" c={status.hasFailed ? 'red' : 'dimmed'} data-testid="file-status">
          {status.text}
        </Text>
      )}
    </>
  );
}
