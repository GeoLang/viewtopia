import type { ReactNode } from 'react';
import { Paper } from '@mantine/core';

// WindowDropZone covers the page at 600 until the dropped files are read
const ABOVE_DROP_ZONE = 601;

export function ReadingCard({ children }: { children: ReactNode }) {
  return (
    <Paper
      withBorder
      p="md"
      w={400}
      maw="90vw"
      style={{ position: 'fixed', top: '20vh', left: '50%', transform: 'translateX(-50%)', zIndex: ABOVE_DROP_ZONE }}
    >
      {children}
    </Paper>
  );
}
