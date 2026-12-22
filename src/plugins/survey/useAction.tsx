import { type ReactNode, useCallback, useState } from 'react';
import { Text } from '@mantine/core';

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export interface Action {
  isBusy: boolean;
  failure: ReactNode;
  run: (request: () => Promise<void>) => Promise<void>;
}

export function useAction(): Action {
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async (request: () => Promise<void>) => {
    setIsBusy(true);
    setError(null);
    try {
      await request();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setIsBusy(false);
    }
  }, []);
  const failure = error && (
    <Text size="xs" c="red">
      {error}
    </Text>
  );
  return { isBusy, failure, run };
}
