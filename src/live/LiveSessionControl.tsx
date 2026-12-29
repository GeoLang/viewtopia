import { useCallback, useEffect, useState } from 'react';
import {
  ActionIcon,
  Badge,
  Button,
  Group,
  Loader,
  Modal,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { modals } from '@mantine/modals';
import { IconBroadcast, IconEye, IconLogout, IconShare } from '@tabler/icons-react';
import { useAuthStore } from '../features/auth/store';
import { useEntryPointStore } from '../onboarding/entryPoints';
import { agoraErrorText, listLiveDocuments } from './api';
import { LiveComments } from './LiveComments';
import { LivePeers } from './LivePeers';
import { LiveShareDialog } from './LiveShareDialog';
import { LiveUndo } from './LiveUndo';
import { useLiveStore } from './liveStore';
import { startLiveDocument } from './startLiveDocument';
import type { LiveDocumentSummary } from './types';

export function confirmLeaveLiveMap() {
  const { document, guest, disconnect } = useLiveStore.getState();
  modals.openConfirmModal({
    title: `Leave "${document.meta.name || 'Live map'}"?`,
    children: (
      <Text size="sm">
        {guest
          ? 'To come back, open the shared link again.'
          : 'To come back, join it again from the Live button.'}
      </Text>
    ),
    labels: { confirm: 'Leave', cancel: 'Stay' },
    onConfirm: disconnect,
  });
}

export function LiveSessionControl() {
  const documentId = useLiveStore((s) => s.documentId);
  const documentName = useLiveStore((s) => s.document.meta.name);
  const connection = useLiveStore((s) => s.connection);
  const role = useLiveStore((s) => s.role);
  const guest = useLiveStore((s) => s.guest);
  const connect = useLiveStore((s) => s.connect);
  const signedIn = useAuthStore((s) => s.token) !== null;
  const requestedEntryPoint = useEntryPointStore((state) => state.requested);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [name, setName] = useState('');
  const [documents, setDocuments] = useState<LiveDocumentSummary[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const openPicker = useCallback(() => {
    setPickerOpen(true);
    setError('');
    setBusy(true);
    listLiveDocuments()
      .then(setDocuments)
      .catch((failure: unknown) => {
        setError(agoraErrorText(failure, 'Could not load your live maps.'));
      })
      .finally(() => setBusy(false));
  }, []);

  useEffect(() => {
    if (requestedEntryPoint !== 'live-session') return;
    useEntryPointStore.getState().consume('live-session');
    if (documentId) return;
    openPicker();
  }, [requestedEntryPoint, documentId, openPicker]);

  const startSession = async () => {
    setBusy(true);
    setError('');
    try {
      await startLiveDocument(name);
      setPickerOpen(false);
      setName('');
    } catch (failure) {
      setError(agoraErrorText(failure, 'Could not start the session.'));
    } finally {
      setBusy(false);
    }
  };

  if (documentId) {
    return (
      <Group gap="xs" wrap="nowrap" data-testid="live-session">
        <Badge
          size="xs"
          variant="dot"
          color={connection === 'open' ? 'green' : 'yellow'}
          data-testid="live-document-name"
          maw={120}
        >
          {documentName || 'Live map'}
        </Badge>
        {role === 'view' && (
          <Tooltip label="View only" events={{ hover: true, focus: true, touch: true }}>
            <IconEye size={16} role="img" aria-label="View only" style={{ flexShrink: 0 }} />
          </Tooltip>
        )}
        <LivePeers />
        <LiveComments />
        <LiveUndo />
        {!guest && (
          <Tooltip label="Share this live map">
            <ActionIcon
              size="sm"
              variant="subtle"
              color="violet"
              aria-label="Share this live map"
              onClick={() => setShareOpen(true)}
            >
              <IconShare size={14} />
            </ActionIcon>
          </Tooltip>
        )}
        <Tooltip label="Leave the live map">
          <ActionIcon
            size="sm"
            variant="subtle"
            color="gray"
            aria-label="Leave the live map"
            onClick={confirmLeaveLiveMap}
          >
            <IconLogout size={14} />
          </ActionIcon>
        </Tooltip>
        <LiveShareDialog
          documentId={documentId}
          opened={shareOpen}
          onClose={() => setShareOpen(false)}
        />
      </Group>
    );
  }

  return (
    <>
      <Button
        size="xs"
        variant="subtle"
        color="violet"
        leftSection={<IconBroadcast size={14} />}
        onClick={openPicker}
      >
        Live
      </Button>
      <Modal
        opened={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Live map session"
        size="md"
      >
        <Stack gap="sm">
          {!signedIn && (
            <Text size="xs" c="orange">
              Sign in to start or join a live map.
            </Text>
          )}
          <Group gap="xs" wrap="nowrap">
            <TextInput
              size="xs"
              flex={1}
              placeholder="New live map name…"
              value={name}
              onChange={(event) => setName(event.currentTarget.value)}
            />
            <Button
              size="xs"
              color="violet"
              disabled={!signedIn}
              onClick={() => void startSession()}
              data-testid="start-live-session"
            >
              Start
            </Button>
          </Group>

          {busy && <Loader size="xs" />}
          {documents.map((document) => (
            <Group key={document.id} justify="space-between" wrap="nowrap">
              <Text size="xs" c="white" truncate>
                {document.name}
              </Text>
              <Button
                size="xs"
                variant="light"
                color="violet"
                onClick={() => {
                  connect({ documentId: document.id });
                  setPickerOpen(false);
                }}
              >
                Join
              </Button>
            </Group>
          ))}
          {!busy && documents.length === 0 && (
            <Text size="xs" c="dimmed">
              No live maps yet.
            </Text>
          )}
          {error && (
            <Text size="xs" c="red" data-testid="live-error">
              {error}
            </Text>
          )}
        </Stack>
      </Modal>
    </>
  );
}
