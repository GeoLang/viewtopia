import { Button, FileButton, type ButtonProps } from '@mantine/core';
import { IconFolderPlus } from '@tabler/icons-react';

export function FolderButton({ onFiles, ...button }: { onFiles: (files: File[]) => void } & ButtonProps) {
  return (
    <FileButton multiple inputProps={{ webkitdirectory: '' }} onChange={(files) => files.length > 0 && onFiles(files)}>
      {(props) => (
        <Button size="xs" variant="default" leftSection={<IconFolderPlus size={14} />} {...button} {...props}>
          Choose folder
        </Button>
      )}
    </FileButton>
  );
}
