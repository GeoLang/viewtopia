import { Box } from '@mantine/core';
import { PanelEmptyState } from '../../components/PanelStates';
import { openLogin } from './accountDialog';

export function LogInPrompt({ message, testId }: { message: string; testId?: string }) {
  return (
    <Box data-testid={testId}>
      <PanelEmptyState message={message} actionLabel="Log in" onAction={openLogin} />
    </Box>
  );
}
