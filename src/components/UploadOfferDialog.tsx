import type { ReactNode } from 'react';
import { Button, Group, Modal, Stack, Text } from '@mantine/core';
import { useAccountDialogStore } from '../features/auth/accountDialog';
import { useAuthStore } from '../features/auth/store';

export function UploadOfferDialog({
  name,
  testId,
  isUploading,
  problem,
  onUpload,
  onDismiss,
  children,
}: {
  name: string;
  testId: string;
  isUploading: boolean;
  problem: string | null;
  onUpload: () => Promise<void>;
  onDismiss: () => void;
  children: ReactNode;
}) {
  const isSignedIn = useAuthStore((state) => state.token !== null);
  const signIn = () => useAccountDialogStore.getState().open({ kind: 'sign-in', view: 'login' });

  return (
    <Modal opened onClose={onDismiss} title={`Upload ${name}`} centered closeOnClickOutside={!isUploading}>
      <Stack gap="sm" data-testid={testId}>
        {children}
        {problem && (
          <Text size="xs" c="red" role="alert">
            {problem}
          </Text>
        )}
        <Group justify="flex-end">
          <Button size="xs" variant="subtle" color="gray" disabled={isUploading} onClick={onDismiss}>
            Cancel
          </Button>
          <Button size="xs" color="violet" loading={isUploading} onClick={isSignedIn ? () => void onUpload() : signIn}>
            {isSignedIn ? 'Upload' : 'Sign in'}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
