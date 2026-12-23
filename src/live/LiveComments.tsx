import { ActionIcon, Indicator, Tooltip } from '@mantine/core';
import { IconMessage } from '@tabler/icons-react';
import { commentThreads } from './comments';
import { LiveCommentsPanel } from './LiveCommentsPanel';
import { useLiveStore } from './liveStore';

export function LiveComments() {
  const comments = useLiveStore((s) => s.document.comments);
  const open = useLiveStore((s) => s.commentsOpen);
  const setOpen = useLiveStore((s) => s.setCommentsOpen);
  const role = useLiveStore((s) => s.role);
  const threads = commentThreads(comments);
  const openThreads = threads.filter((thread) => !thread.root.resolved).length;
  const nothingToRead = role === 'view' && threads.length === 0;

  return (
    <>
      <Indicator
        size={14}
        offset={2}
        color="violet"
        label={openThreads}
        disabled={openThreads === 0}
      >
        <Tooltip
          label={
            nothingToRead
              ? 'No comments yet. This map is read only, so you cannot add one.'
              : 'Comments on this live map'
          }
        >
          <ActionIcon
            size="sm"
            variant="subtle"
            color="violet"
            aria-label="Comments on this live map"
            // mantine tooltips do not open over a natively disabled button
            data-disabled={nothingToRead || undefined}
            aria-disabled={nothingToRead}
            onClick={() => {
              if (!nothingToRead) setOpen(!open);
            }}
          >
            <IconMessage size={14} />
          </ActionIcon>
        </Tooltip>
      </Indicator>
      {open && <LiveCommentsPanel onClose={() => setOpen(false)} />}
    </>
  );
}
