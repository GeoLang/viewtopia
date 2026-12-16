import { useState } from 'react';
import { Text, TextInput } from '@mantine/core';
import type { ElementProperty } from './elementService';

function shownValue(value: ElementProperty['value']): string {
  return String(value);
}

export function draftLiteral(draft: string, current: ElementProperty['value']): string | number | boolean {
  if (typeof current === 'boolean') {
    if (draft === 'true' || draft === 'false') return draft === 'true';
    return draft;
  }
  if (typeof current === 'number') {
    const trimmed = draft.trim();
    if (trimmed !== '' && Number.isFinite(Number(trimmed))) return Number(trimmed);
    return draft;
  }
  return draft;
}

export function PropertyValueEditor({
  name,
  propertyKey,
  property,
  onSave,
}: {
  name: string;
  propertyKey: string;
  property: ElementProperty;
  onSave: (key: string, value: string | number | boolean) => Promise<void>;
}) {
  const [draft, setDraft] = useState(shownValue(property.value));
  const [savedValue, setSavedValue] = useState(property.value);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  if (savedValue !== property.value) {
    setSavedValue(property.value);
    setDraft(shownValue(property.value));
    setError(null);
  }

  const save = () => {
    const next = draftLiteral(draft, property.value);
    if (next === property.value || saving) return;
    setSaving(true);
    setError(null);
    onSave(propertyKey, next)
      .catch((failure: unknown) => {
        setError(failure instanceof Error ? failure.message : 'The property could not be saved.');
      })
      .finally(() => setSaving(false));
  };

  return (
    <>
      <TextInput
        aria-label={name}
        size="xs"
        value={draft}
        disabled={saving}
        onChange={(event) => setDraft(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') save();
        }}
      />
      {error && (
        <Text size="xs" c="red" data-testid="property-edit-error">
          {error}
        </Text>
      )}
    </>
  );
}
