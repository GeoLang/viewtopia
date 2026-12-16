import type { ElementProperty } from '../features/elements/elementService';
import type { IfcElements } from './ifcElements';
import { editIfc } from './readIfc';
import type { PropertyEdit } from './worker';

interface AppliedEdit extends PropertyEdit {
  before: (ElementProperty | undefined)[];
}

export class EditedIfc {
  private applied: AppliedEdit[] = [];
  private latest: Promise<File>;

  constructor(
    readonly original: File,
    readonly elements: IfcElements,
    savedEdits: PropertyEdit[],
  ) {
    this.latest = savedEdits.length === 0 ? Promise.resolve(original) : editIfc(original, savedEdits);
    for (const edit of savedEdits) this.record(edit);
  }

  private record(edit: PropertyEdit): void {
    this.applied.push({ ...edit, before: this.elements.setProperty(edit.expressIds, edit.key, edit.value) });
  }

  private afterLatest(change: (latest: File) => Promise<File>): Promise<File> {
    const before = this.latest;
    const changed = before.then(change);
    this.latest = changed.catch(() => before);
    return changed;
  }

  get edits(): PropertyEdit[] {
    return this.applied.map(({ before: _before, ...edit }) => edit);
  }

  file(): Promise<File> {
    return this.latest;
  }

  async apply(edit: PropertyEdit): Promise<void> {
    await this.afterLatest(async (latest) => {
      const changed = await editIfc(latest, [edit]);
      this.record(edit);
      return changed;
    });
  }

  async undo(): Promise<void> {
    await this.afterLatest(async () => {
      const kept = this.edits.slice(0, -1);
      const changed = kept.length === 0 ? this.original : await editIfc(this.original, kept);
      const undone = this.applied.pop();
      if (undone) this.elements.restoreProperty(undone.expressIds, undone.key, undone.before);
      return changed;
    });
  }
}
