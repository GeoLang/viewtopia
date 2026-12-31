import { Button, Group, Paper, Stack, Text } from '@mantine/core';

export function NavigationBadge({
  testIds,
  title,
  hint,
  notice,
  leaveLabel = 'Leave',
  onLeave,
}: {
  testIds: { badge: string; hint: string; notice: string };
  title: string;
  hint: string;
  notice: string | null;
  leaveLabel?: string;
  onLeave: () => void;
}) {
  return (
    <Paper
      data-testid={testIds.badge}
      p="xs"
      shadow="sm"
      style={{ position: 'absolute', top: 8, left: 'calc(50% + (var(--map-card-space, 0px) - var(--panel-dock-space, 0px)) / 2)', transform: 'translateX(-50%)', zIndex: 5, maxWidth: 'min(420px, calc(100% - var(--map-card-space, 0px) - var(--panel-dock-space, 0px) - 16px))' }}
    >
      <Group gap="xs" wrap="nowrap" align="flex-start">
        <Stack gap={2}>
          <Text size="xs" fw={600}>
            {title}
          </Text>
          <Text size="xs" c="dimmed" data-testid={testIds.hint}>
            {hint}
          </Text>
          {notice && (
            <Text size="xs" c="yellow" data-testid={testIds.notice}>
              {notice}
            </Text>
          )}
        </Stack>
        <Button size="compact-xs" variant="light" color="violet" onClick={onLeave} style={{ flexShrink: 0 }}>
          {leaveLabel}
        </Button>
      </Group>
    </Paper>
  );
}
