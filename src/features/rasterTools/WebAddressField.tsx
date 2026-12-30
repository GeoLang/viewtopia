import { Button, Group, TextInput } from '@mantine/core';
import { useState } from 'react';

const RASTER_FILE_NAME = /\.(tiff?|img|jp2)$/i;

async function rasterAt(address: string): Promise<File> {
  const { pathname } = new URL(address, window.location.origin);
  const response = await fetch(address).catch(() => null);
  if (!response) throw new Error('The raster could not be read. Its server may not allow other websites to read it.');
  if (!response.ok) throw new Error(`The server of the raster answered HTTP ${response.status}.`);
  const name = decodeURIComponent(pathname.split('/').at(-1) ?? '');
  // tiletopia reads the format from the end of the name
  return new File([await response.blob()], RASTER_FILE_NAME.test(name) ? name : `${name || 'raster'}.tif`);
}

export function WebAddressField({
  firstAddress,
  isDisabled,
  onFile,
  onProblem,
}: {
  firstAddress: string;
  isDisabled: boolean;
  onFile: (file: File) => Promise<void>;
  onProblem: (failure: Error) => void;
}) {
  const [address, setAddress] = useState(firstAddress);
  const [isLoading, setIsLoading] = useState(false);
  const load = () => {
    setIsLoading(true);
    rasterAt(address.trim())
      .then(onFile)
      .catch(onProblem)
      .finally(() => setIsLoading(false));
  };
  return (
    <Group gap="xs" wrap="nowrap" align="flex-end">
      <TextInput
        size="xs"
        flex={1}
        label="Or from a web address"
        placeholder="https://example.com/dem.tif"
        value={address}
        onChange={(event) => setAddress(event.currentTarget.value)}
      />
      <Button size="xs" variant="default" loading={isLoading} disabled={isDisabled || !address.trim()} onClick={load}>
        Load
      </Button>
    </Group>
  );
}
