import { Image, Paper, ScrollArea, Table, Text } from '@mantine/core';
import { useEffect, useState } from 'react';
import { authHeaders, noticeRefusal } from '../lib/apiAuth';
import type { ReplyFigure } from '../viewer/uiSpec';

const NOT_FOUND = 404;

async function readOutput(path: string): Promise<Blob> {
  const file = path.split('/').pop() ?? path;
  const response = await fetch(`/agent/outputs/${encodeURIComponent(file)}`, { headers: authHeaders() });
  noticeRefusal(response.status);
  if (response.status === NOT_FOUND) {
    throw new Error('the file is gone. Analysis outputs belong to the account that ran them, and are not kept forever.');
  }
  if (!response.ok) throw new Error(`the agent answered HTTP ${response.status}.`);
  return response.blob();
}

function OutputImage({ path, title }: { path: string; title: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    // geolang reads the token from the Authorization header only, which an img src cannot send
    readOutput(path)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setFailure(reason instanceof Error ? reason.message : String(reason));
      });
    return () => {
      cancelled = true;
      if (objectUrl !== null) URL.revokeObjectURL(objectUrl);
    };
  }, [path]);

  if (failure) {
    return (
      <Text size="xs" c="red.4">
        The image could not be loaded: {failure}
      </Text>
    );
  }
  if (url === null) return null;
  return (
    <a href={url} target="_blank" rel="noreferrer" title="Open at full size">
      <Image src={url} alt={title || path} radius="sm" />
    </a>
  );
}

export function ReplyFigureView({ figure }: { figure: ReplyFigure }) {
  return (
    <Paper mt={4} p="xs" radius={8} bg="dark.7" maw="85%" withBorder data-testid="reply-figure">
      {figure.title && (
        <Text size="sm" fw={600} c="gray.1" mb={4}>
          {figure.title}
        </Text>
      )}
      {figure.type === 'image' ? (
        <OutputImage path={figure.path} title={figure.title} />
      ) : (
        <ScrollArea.Autosize mah={320}>
          <Table
            fz="xs"
            stickyHeader
            data={{ head: figure.columns, body: figure.rows }}
          />
        </ScrollArea.Autosize>
      )}
    </Paper>
  );
}
