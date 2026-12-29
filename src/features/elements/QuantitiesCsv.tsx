import { Button, Group, Stack, Text } from '@mantine/core';
import { CopyField } from '../auth/AccountForm';
import { saveDownloadedFile, type DownloadedFile } from '../coordination/api';

export function QuantitiesCsv({
  path,
  readFile,
  followedVersion,
  onError,
}: {
  path: string;
  readFile: () => Promise<DownloadedFile>;
  followedVersion: string;
  onError: (failure: unknown) => void;
}) {
  return (
    <Stack gap={4} data-testid="quantities-csv">
      <Group gap={4}>
        <Button
          size="compact-xs"
          variant="light"
          color="violet"
          onClick={() => readFile().then(saveDownloadedFile).catch(onError)}
        >
          Download CSV
        </Button>
      </Group>
      <CopyField label="CSV link" value={`${window.location.origin}${path}`} />
      <Text size="xs" c="dimmed">
        For Power BI and Excel. It follows {followedVersion}. Add ?access_token= and an access token from your account that may load assets.
      </Text>
    </Stack>
  );
}
