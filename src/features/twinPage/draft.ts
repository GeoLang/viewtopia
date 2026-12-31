import { getProjectState, PtolemyRequestError, replaceProjectState } from '../../projects/api';
import { EditConflict } from './catalogueEdits';
import { EMPTY_TWIN_PAGE, parseTwinPage, type TwinPageContent } from './content';

export const TWIN_STATE_KEY = 'twin';

export interface TwinDraft {
  content: TwinPageContent;
  // null until somebody saves the page for the first time
  updatedAt: string | null;
}

export type PageEdit = (content: TwinPageContent) => TwinPageContent;

export type SaveOutcome =
  | { state: 'saved'; draft: TwinDraft; hasOtherChanges: boolean }
  | { state: 'conflict'; draft: TwinDraft; reason: string };

export async function readTwinDraft(projectId: string): Promise<TwinDraft> {
  const stored = await getProjectState<unknown>(projectId, TWIN_STATE_KEY);
  if (!stored) return { content: EMPTY_TWIN_PAGE, updatedAt: null };
  return { content: parseTwinPage(stored.value), updatedAt: stored.updatedAt };
}

const CONFLICT = 409;
const MOST_TRIES = 4;

export async function saveTwinDraft(projectId: string, opened: TwinDraft, edit: PageEdit): Promise<SaveOutcome> {
  let draft = opened;
  for (let tries = 1; ; tries += 1) {
    let content: TwinPageContent;
    try {
      content = parseTwinPage(edit(draft.content));
    } catch (failure) {
      if (!(failure instanceof EditConflict)) throw failure;
      return { state: 'conflict', draft, reason: failure.message };
    }
    try {
      const updatedAt = await replaceProjectState(projectId, TWIN_STATE_KEY, content, draft.updatedAt);
      return { state: 'saved', draft: { content, updatedAt }, hasOtherChanges: tries > 1 };
    } catch (failure) {
      const isConflict = failure instanceof PtolemyRequestError && failure.status === CONFLICT;
      if (!isConflict || tries === MOST_TRIES) throw failure;
    }
    draft = await readTwinDraft(projectId);
  }
}
