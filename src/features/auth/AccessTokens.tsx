import { useCallback, useEffect, useState } from 'react';
import { Alert, Badge, Button, Center, Group, Loader, Paper, Stack, Table, Text, Title } from '@mantine/core';
import { modals } from '@mantine/modals';
import { formatBytes } from '../tilesets/api';
import {
  type AccessToken,
  deleteAccessToken,
  listAccessTokens,
  readTokenUse,
  renewAccessToken,
  type TokenUse,
  USAGE_DAYS,
} from './accessTokenApi';
import { AccessTokenForm } from './AccessTokenForm';
import { CopyField, Refusal, refusalText } from './AccountForm';

type View =
  | { kind: 'list' }
  | { kind: 'form'; token: AccessToken | null }
  | { kind: 'use'; token: AccessToken };

function requestCount(requests: number): string {
  return `${requests.toLocaleString('en')} ${requests === 1 ? 'request' : 'requests'}`;
}

function grantSummary({ scopes, assetIds, allowedUrls, expiration }: AccessToken): string {
  const assets = assetIds ? `${assetIds.length} chosen ${assetIds.length === 1 ? 'asset' : 'assets'}` : 'every asset you own';
  const pages = allowedUrls ? allowedUrls.join(', ') : 'every page';
  const end = expiration ? `ends ${expiration.slice(0, 10)}` : 'never ends';
  return `${scopes.join(', ')}. For ${assets}, on ${pages}, ${end}.`;
}

function DailyUse({ token, use, onBack }: { token: AccessToken; use?: TokenUse; onBack: () => void }) {
  const days = [...(use?.days ?? [])].sort((a, b) => b.date.localeCompare(a.date));
  return (
    <Stack gap="sm">
      <Title order={5} style={{ overflowWrap: 'anywhere' }}>Use of {token.name}</Title>
      {days.length === 0 ? (
        <Text size="sm" c="dimmed">No requests in the last {USAGE_DAYS} days.</Text>
      ) : (
        <Table aria-label="Use per day" maw={420}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Day (UTC)</Table.Th>
              <Table.Th ta="right">Requests</Table.Th>
              <Table.Th ta="right">Sent</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {days.map((day) => (
              <Table.Tr key={day.date}>
                <Table.Td>{day.date}</Table.Td>
                <Table.Td ta="right">{day.requests.toLocaleString('en')}</Table.Td>
                <Table.Td ta="right">{formatBytes(day.bytes)}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
      <Group>
        <Button variant="default" onClick={onBack}>Back</Button>
      </Group>
    </Stack>
  );
}

function TokenCard({
  token,
  use,
  onShowUse,
  onChange,
  onRenew,
  onDelete,
}: {
  token: AccessToken;
  use?: TokenUse;
  onShowUse: () => void;
  onChange: () => void;
  onRenew: () => void;
  onDelete: () => void;
}) {
  const hasEnded = token.expiration !== undefined && Date.parse(token.expiration) <= Date.now();
  const buttons = [
    { label: 'Use per day', onClick: onShowUse, color: 'gray', isShown: true },
    // tiletopia takes no change of the default token except a new value
    { label: 'Change', onClick: onChange, color: 'violet', isShown: !token.isDefault },
    { label: 'New value', onClick: onRenew, color: 'violet', isShown: true },
    { label: 'Delete', onClick: onDelete, color: 'red', isShown: !token.isDefault },
  ];
  return (
    <Paper withBorder p="sm" data-testid="access-token">
      <Stack gap={6}>
        <Group gap="xs">
          <Text size="sm" fw={600} style={{ overflowWrap: 'anywhere' }}>{token.name}</Text>
          {token.isDefault && <Badge size="xs" color="gray">Default</Badge>}
          {hasEnded && <Badge size="xs" color="red">Ended</Badge>}
        </Group>
        <Text size="xs" c="dimmed" style={{ overflowWrap: 'anywhere' }}>{grantSummary(token)}</Text>
        <Text size="xs">
          {use && use.requests > 0
            ? `${requestCount(use.requests)} and ${formatBytes(use.bytes)} in the last ${USAGE_DAYS} days`
            : `No requests in the last ${USAGE_DAYS} days`}
        </Text>
        <Group gap={4}>
          {buttons
            .filter(({ isShown }) => isShown)
            .map(({ label, onClick, color }) => (
              <Button
                key={label}
                size="compact-xs"
                variant="light"
                color={color}
                aria-label={`${label}: ${token.name}`}
                onClick={onClick}
              >
                {label}
              </Button>
            ))}
        </Group>
      </Stack>
    </Paper>
  );
}

export function AccessTokens() {
  const [view, setView] = useState<View>({ kind: 'list' });
  const [tokens, setTokens] = useState<AccessToken[] | null>(null);
  const [useByToken, setUseByToken] = useState<ReadonlyMap<string, TokenUse>>(new Map());
  const [newValue, setNewValue] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const [readTokens, readUse] = await Promise.all([listAccessTokens(), readTokenUse()]);
      setTokens(readTokens);
      setUseByToken(readUse);
    } catch (failure) {
      setRefusal(refusalText(failure));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const showSaved = (value: string | undefined) => {
    setRefusal(null);
    setNewValue(value ?? null);
    setView({ kind: 'list' });
    void reload();
  };

  const confirmThen = (
    question: { title: string; text: string; confirm: string },
    change: () => Promise<string | undefined>,
  ) => {
    modals.openConfirmModal({
      title: question.title,
      children: <Text size="sm">{question.text}</Text>,
      labels: { confirm: question.confirm, cancel: 'Cancel' },
      confirmProps: { color: 'red' },
      onConfirm: () => {
        change()
          .then(showSaved)
          .catch((failure: unknown) => setRefusal(refusalText(failure)));
      },
    });
  };

  const backToList = () => setView({ kind: 'list' });
  if (view.kind === 'form') {
    return <AccessTokenForm token={view.token} onSaved={showSaved} onBack={backToList} />;
  }
  if (view.kind === 'use') {
    return <DailyUse token={view.token} use={useByToken.get(view.token.id)} onBack={backToList} />;
  }
  return (
    <Stack gap="sm">
      <Text size="sm" c="dimmed">
        Apps such as CesiumJS load your assets with a token. Anyone who sees a page can copy its
        token, so allow only what the page needs.
      </Text>
      <Refusal>{refusal}</Refusal>
      {newValue && (
        <Alert color="green" variant="light" title="Copy the value now, it is not shown again">
          <Stack gap="xs">
            <CopyField label="Token value" value={newValue} />
            <Group>
              <Button size="xs" variant="default" onClick={() => setNewValue(null)}>
                Done
              </Button>
            </Group>
          </Stack>
        </Alert>
      )}
      <Group>
        <Button color="violet" onClick={() => setView({ kind: 'form', token: null })}>
          New token
        </Button>
      </Group>
      {!tokens && !refusal && (
        <Center py="lg">
          <Loader size="sm" color="violet" />
        </Center>
      )}
      {tokens?.map((token) => (
        <TokenCard
          key={token.id}
          token={token}
          use={useByToken.get(token.id)}
          onShowUse={() => setView({ kind: 'use', token })}
          onChange={() => setView({ kind: 'form', token })}
          onRenew={() =>
            confirmThen(
              {
                title: 'Make a new value?',
                text: `The old value of ${token.name} stops working at once.`,
                confirm: 'New value',
              },
              async () => (await renewAccessToken(token.id)).token,
            )
          }
          onDelete={() =>
            confirmThen(
              {
                title: 'Delete the token?',
                text: `Pages and apps that use ${token.name} stop loading your assets.`,
                confirm: 'Delete',
              },
              async () => {
                await deleteAccessToken(token.id);
                return undefined;
              },
            )
          }
        />
      ))}
    </Stack>
  );
}
