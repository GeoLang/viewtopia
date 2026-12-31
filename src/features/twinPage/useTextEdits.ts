import { useState } from 'react';
import type { TextEdits } from './catalogueEdits';
import type { TwinPageContent } from './content';
import type { SavePage } from './useTwinDraft';

interface EditedTexts<Texts> {
  stored: Texts;
  storedIn: (content: TwinPageContent) => Partial<Texts>;
  withEdits: (content: TwinPageContent, edits: TextEdits<Texts>) => TwinPageContent;
  save: SavePage;
}

export function useTextEdits<Texts extends { [Field in keyof Texts]?: string }>({
  stored,
  storedIn,
  withEdits,
  save,
}: EditedTexts<Texts>) {
  const [edits, setEdits] = useState<TextEdits<Texts>>({ before: {}, after: {} });
  const fields = Object.keys(edits.after) as (keyof Texts)[];

  const inputProps = (field: keyof Texts) => ({
    size: 'xs',
    value: edits.after[field] ?? stored[field],
    onChange: (event: { currentTarget: { value: string } }) =>
      setEdits({
        before: { [field]: stored[field], ...edits.before },
        after: { ...edits.after, [field]: event.currentTarget.value },
      }),
  });

  const submit = async () => {
    const result = await save((content) => withEdits(content, edits));
    if (result.state === 'saved') setEdits({ before: {}, after: {} });
    if (result.state === 'conflict') setEdits({ before: storedIn(result.draft.content), after: edits.after });
  };

  return { inputProps, submit, isChanged: fields.some((field) => edits.after[field] !== stored[field]) };
}
