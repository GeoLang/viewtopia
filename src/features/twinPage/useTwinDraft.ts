import { useEffect, useMemo, useRef, useState } from 'react';
import { notifications } from '@mantine/notifications';
import { EditConflict } from './catalogueEdits';
import type { TwinPageContent } from './content';
import { readTwinDraft, saveTwinDraft, type PageEdit, type SaveOutcome, type TwinDraft } from './draft';

export type SaveResult = SaveOutcome | { state: 'failed' };
export type SavePage = (edit: PageEdit) => Promise<SaveResult>;

const failureText = (failure: unknown) => (failure instanceof Error ? failure.message : String(failure));

export interface TwinDraftEditor {
  // null while it is read, and when it could not be read
  content: TwinPageContent | null;
  updatedAt: string | null;
  readProblem: string | null;
  isSaving: boolean;
  save: SavePage;
}

function withUnsavedEdits(content: TwinPageContent, edits: PageEdit[]): TwinPageContent {
  return edits.reduce((edited, edit) => {
    try {
      return edit(edited);
    } catch (failure) {
      if (failure instanceof EditConflict) return edited;
      throw failure;
    }
  }, content);
}

function showOutcome(outcome: SaveOutcome): void {
  if (outcome.state === 'conflict') {
    notifications.show({ title: 'Your change was not saved', message: outcome.reason, color: 'red', autoClose: false });
  } else if (outcome.hasOtherChanges) {
    notifications.show({
      title: 'Another editor changed the page too',
      message: 'Your change was added to theirs, and both are saved.',
      color: 'yellow',
    });
  }
}

export function useTwinDraft(projectId: string): TwinDraftEditor {
  const [draft, setDraft] = useState<TwinDraft | null>(null);
  const [readProblem, setReadProblem] = useState<string | null>(null);
  const [unsavedEdits, setUnsavedEdits] = useState<PageEdit[]>([]);
  // the version the next save replaces, which a waiting save reads before the page is drawn again
  const newest = useRef<TwinDraft | null>(null);
  const lastSave = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    let isCurrent = true;
    readTwinDraft(projectId).then(
      (read) => {
        if (!isCurrent) return;
        newest.current = read;
        setDraft(read);
      },
      (failure: unknown) => {
        if (isCurrent) setReadProblem(failureText(failure));
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [projectId]);

  const saveNow = async (edit: PageEdit): Promise<SaveResult> => {
    if (!newest.current) throw new Error('the page was changed before it was read');
    try {
      const outcome = await saveTwinDraft(projectId, newest.current, edit);
      newest.current = outcome.draft;
      setDraft(outcome.draft);
      showOutcome(outcome);
      return outcome;
    } catch (failure) {
      notifications.show({ title: 'The page was not saved', message: failureText(failure), color: 'red', autoClose: false });
      return { state: 'failed' };
    } finally {
      setUnsavedEdits((edits) => edits.filter((unsaved) => unsaved !== edit));
    }
  };

  const save: SavePage = (edit) => {
    setUnsavedEdits((edits) => [...edits, edit]);
    const saving = lastSave.current.then(() => saveNow(edit));
    lastSave.current = saving;
    return saving;
  };

  const content = useMemo(() => draft && withUnsavedEdits(draft.content, unsavedEdits), [draft, unsavedEdits]);
  return { content, updatedAt: draft?.updatedAt ?? null, readProblem, isSaving: unsavedEdits.length > 0, save };
}
