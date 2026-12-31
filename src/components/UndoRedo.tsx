import { useEffect } from 'react';
import { ActionIcon, Tooltip } from '@mantine/core';
import { IconArrowBackUp, IconArrowForwardUp } from '@tabler/icons-react';
import { useCanRedoLive, useCanUndoLive, useLiveStore, useViewOnlyLive } from '../live/liveStore';
import { useLayerHistoryStore } from '../store/layerHistory';

/** A focused text field has its own undo, which the shortcut must not take. */
export function editingText(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

function hasTextUndo(target: EventTarget | null): boolean {
  // mantine selects are read-only inputs
  if (target instanceof HTMLInputElement && (target.readOnly || target.type === 'checkbox')) return false;
  return editingText(target);
}

function useHistory() {
  const isLive = useLiveStore((s) => s.documentId !== null);
  const canUndoLive = useCanUndoLive();
  const canRedoLive = useCanRedoLive();
  const undoLive = useLiveStore((s) => s.undo);
  const redoLive = useLiveStore((s) => s.redo);
  const layers = useLayerHistoryStore();
  if (isLive) return { canUndo: canUndoLive, canRedo: canRedoLive, undo: undoLive, redo: redoLive };
  return {
    canUndo: layers.undoSteps.length > 0,
    canRedo: layers.redoSteps.length > 0,
    undo: layers.undo,
    redo: layers.redo,
  };
}

export function UndoRedo() {
  const viewOnly = useViewOnlyLive();
  const { canUndo, canRedo, undo, redo } = useHistory();

  useEffect(() => {
    if (viewOnly) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z') return;
      if (hasTextUndo(event.target)) return;
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [viewOnly, undo, redo]);

  if (viewOnly) return null;

  return (
    <>
      <Tooltip label="Undo your last change (Ctrl+Z)">
        <ActionIcon
          size="sm"
          variant="subtle"
          color="gray"
          aria-label="Undo your last change"
          disabled={!canUndo}
          onClick={undo}
          data-testid="undo"
        >
          <IconArrowBackUp size={14} />
        </ActionIcon>
      </Tooltip>
      <Tooltip label="Redo your last change (Ctrl+Shift+Z)">
        <ActionIcon
          size="sm"
          variant="subtle"
          color="gray"
          aria-label="Redo your last change"
          disabled={!canRedo}
          onClick={redo}
          data-testid="redo"
        >
          <IconArrowForwardUp size={14} />
        </ActionIcon>
      </Tooltip>
    </>
  );
}
