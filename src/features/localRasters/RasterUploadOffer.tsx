import { Button, Group, Modal, Stack, Text } from '@mantine/core';
import { useAccountDialogStore } from '../auth/accountDialog';
import { useAuthStore } from '../auth/store';
import { useRasterUploadStore } from './uploadOffer';

export function RasterUploadOffer() {
  const { offers, isUploading, problem, dismiss, upload } = useRasterUploadStore();
  const isSignedIn = useAuthStore((state) => state.token !== null);
  const [raster] = offers;
  if (!raster) return null;
  const signIn = () => useAccountDialogStore.getState().open({ kind: 'sign-in', view: 'login' });

  return (
    <Modal opened onClose={dismiss} title={`Upload ${raster.name}`} centered closeOnClickOutside={!isUploading}>
      <Stack gap="sm" data-testid="raster-upload-offer">
        {raster.reason && <Text size="sm">{raster.reason}</Text>}
        <Text size="xs" c="dimmed">
          {raster.reason ? 'The server draws files of any size. ' : 'The layer is then saved with projects and can be shared. '}
          The file is stored under Assets in your account.
        </Text>
        {problem && (
          <Text size="xs" c="red" role="alert">
            {problem}
          </Text>
        )}
        <Group justify="flex-end">
          <Button size="xs" variant="subtle" color="gray" disabled={isUploading} onClick={dismiss}>
            Cancel
          </Button>
          <Button size="xs" color="violet" loading={isUploading} onClick={isSignedIn ? () => void upload() : signIn}>
            {isSignedIn ? 'Upload' : 'Sign in'}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
