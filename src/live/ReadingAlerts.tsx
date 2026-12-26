import { useCallback, useEffect, useState } from 'react';
import { ActionIcon, Button, Divider, Group, NumberInput, Select, Stack, Text, TextInput } from '@mantine/core';
import { IconTrash } from '@tabler/icons-react';
import { agoraErrorText, createReadingAlert, deleteReadingAlert, listReadingAlerts } from './api';
import { THRESHOLD_CHOICES, thresholdLabel } from './thresholds';
import type { ReadingAlert, ThresholdOp } from './types';

export function ReadingAlerts({ documentId }: { documentId: string }) {
  const [alerts, setAlerts] = useState<ReadingAlert[]>([]);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [asset, setAsset] = useState('');
  const [kind, setKind] = useState('');
  const [thresholdOp, setThresholdOp] = useState<ThresholdOp>('gt');
  const [thresholdValue, setThresholdValue] = useState<number | string>('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');

  const refresh = useCallback(async () => {
    try {
      setAlerts(await listReadingAlerts(documentId));
      setError('');
    } catch (failure) {
      setError(agoraErrorText(failure, 'Could not load the alerts.'));
    }
  }, [documentId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const add = async () => {
    setCreating(true);
    setError('');
    try {
      await createReadingAlert(documentId, {
        name: name.trim(),
        kind: kind.trim(),
        thresholdOp,
        thresholdValue: Number(thresholdValue),
        ...(asset.trim() ? { asset: asset.trim() } : {}),
        ...(webhookUrl.trim() ? { webhookUrl: webhookUrl.trim() } : {}),
        ...(webhookSecret ? { webhookSecret } : {}),
      });
      setName('');
      setWebhookUrl('');
      setWebhookSecret('');
      await refresh();
    } catch (failure) {
      setError(agoraErrorText(failure, 'Could not create the alert.'));
    } finally {
      setCreating(false);
    }
  };

  const remove = async (alertId: string) => {
    setError('');
    try {
      await deleteReadingAlert(documentId, alertId);
      await refresh();
    } catch (failure) {
      setError(agoraErrorText(failure, 'Could not delete that alert.'));
    }
  };

  return (
    <Stack gap="xs" data-testid="reading-alerts">
      <Divider label="Reading alerts" labelPosition="left" />
      {alerts.map((alert) => (
        <Stack key={alert.id} gap={0} data-testid={`reading-alert-${alert.id}`}>
          <Group gap="xs" wrap="nowrap" justify="space-between">
            <Text size="xs" c="white" truncate flex={1}>
              {alert.name}
            </Text>
            <ActionIcon
              size="sm"
              variant="subtle"
              color="red"
              title={`Delete ${alert.name}`}
              aria-label={`Delete ${alert.name}`}
              onClick={() => void remove(alert.id)}
            >
              <IconTrash size={14} />
            </ActionIcon>
          </Group>
          <Text size="xs" c="dimmed">
            {alert.asset ?? 'Any asset'}, {alert.kind} {thresholdLabel(alert.thresholdOp, alert.thresholdValue)}
          </Text>
          {alert.lastError && (
            <Text size="xs" c="orange">
              {alert.lastError}
            </Text>
          )}
        </Stack>
      ))}
      {error && (
        <Text size="xs" c="red" data-testid="reading-alert-error">
          {error}
        </Text>
      )}
      <TextInput size="xs" label="Alert name" value={name} onChange={(event) => setName(event.currentTarget.value)} />
      <Group gap="xs" wrap="nowrap" grow>
        <TextInput
          size="xs"
          label="Asset id"
          placeholder="Any asset"
          value={asset}
          onChange={(event) => setAsset(event.currentTarget.value)}
        />
        <TextInput
          size="xs"
          label="Alert reading kind"
          placeholder="temperature"
          value={kind}
          onChange={(event) => setKind(event.currentTarget.value)}
        />
      </Group>
      <Group gap="xs" wrap="nowrap" grow>
        <Select
          size="xs"
          label="Alert when"
          allowDeselect={false}
          data={THRESHOLD_CHOICES}
          value={thresholdOp}
          onChange={(picked) => {
            const choice = THRESHOLD_CHOICES.find(({ value }) => value === picked);
            if (choice) setThresholdOp(choice.value);
          }}
        />
        <NumberInput size="xs" label="Limit" value={thresholdValue} onChange={setThresholdValue} />
      </Group>
      <TextInput
        size="xs"
        label="Webhook URL"
        placeholder="Optional"
        value={webhookUrl}
        onChange={(event) => setWebhookUrl(event.currentTarget.value)}
      />
      <TextInput
        size="xs"
        type="password"
        label="Webhook secret"
        placeholder="Optional"
        value={webhookSecret}
        onChange={(event) => setWebhookSecret(event.currentTarget.value)}
      />
      <Button
        size="xs"
        variant="light"
        color="violet"
        loading={creating}
        disabled={!name.trim() || !kind.trim() || thresholdValue === ''}
        onClick={() => void add()}
      >
        Add alert
      </Button>
      <Text size="xs" c="dimmed">
        Members get a notification when a reading passes the limit, at most one per asset in 5 minutes.
      </Text>
    </Stack>
  );
}
