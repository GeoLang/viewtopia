import { ActionIcon, Divider, Group, Stack, Text } from '@mantine/core';
import { IconTrash } from '@tabler/icons-react';
import { useCallback, useEffect, useState } from 'react';
import { agoraErrorText, listShareLinks, revokeShareLink, type ShareLink } from './api';

interface ShareLinksProps {
  documentId: string;
  // the link made in this dialog, so the list is read again when there is a new one
  newestLink: string;
  userName: (userId: string) => string;
  onRevoked: () => void;
}

export function ShareLinks({ documentId, newestLink, userName, onRevoked }: ShareLinksProps) {
  const [links, setLinks] = useState<ShareLink[]>([]);
  const [error, setError] = useState('');
  const [revokingId, setRevokingId] = useState('');

  const readLinks = useCallback(async () => {
    try {
      setLinks(await listShareLinks(documentId));
      setError('');
    } catch (failure) {
      setError(agoraErrorText(failure, 'Could not load the links.'));
    }
  }, [documentId]);
  useEffect(() => {
    void readLinks();
  }, [readLinks, newestLink]);

  const revoke = async (link: ShareLink) => {
    setRevokingId(link.id);
    try {
      await revokeShareLink(documentId, link.id);
      onRevoked();
      await readLinks();
    } catch (failure) {
      setError(agoraErrorText(failure, 'Could not turn that link off.'));
    } finally {
      setRevokingId('');
    }
  };

  if (links.length === 0 && !error) return null;
  return (
    <Stack gap="xs" data-testid="share-links">
      <Divider label="Links that work" labelPosition="left" />
      {links.map((link) => {
        const made = new Date(link.createdAt).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' });
        const name = `${link.role === 'view' ? 'Can view' : 'Can edit'}, made ${made}`;
        return (
          <Group key={link.id} gap="xs" wrap="nowrap" justify="space-between">
            <Text size="xs" c="white" flex={1}>
              {name} by {userName(link.createdBy)}
            </Text>
            <ActionIcon
              size="sm"
              variant="subtle"
              color="red"
              title={`Turn off: ${name}`}
              aria-label={`Turn off: ${name}`}
              disabled={revokingId !== ''}
              onClick={() => void revoke(link)}
            >
              <IconTrash size={14} />
            </ActionIcon>
          </Group>
        );
      })}
      {error && (
        <Text size="xs" c="red" data-testid="share-links-error">
          {error}
        </Text>
      )}
      <Text size="xs" c="dimmed">
        A link works until it is turned off. Whoever has the map open through it is disconnected.
      </Text>
    </Stack>
  );
}
