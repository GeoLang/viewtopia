import { useState, type ReactNode } from 'react';
import { ActionIcon, Button, CopyButton, Group, PasswordInput, Stack, Text, TextInput } from '@mantine/core';
import { IconCheck, IconCopy } from '@tabler/icons-react';

export function refusalText(failure: unknown): string {
  return failure instanceof Error ? failure.message : String(failure);
}

// tiletopia's reasons are lowercase, have no full stop, and can start with a field name such as allowedUrls
export function asSentence(reason: string): string {
  const sentence = reason.replace(/^[a-z]+\b/, (word) => word[0].toUpperCase() + word.slice(1));
  return /[.!?]$/.test(sentence) ? sentence : `${sentence}.`;
}

export function Refusal({ children }: { children: string | null }) {
  if (!children) return null;
  return (
    <Text size="sm" c="red" role="alert">
      {asSentence(children)}
    </Text>
  );
}

interface AccountFormProps {
  submitLabel: string;
  onSubmit: () => Promise<void>;
  onBack?: () => void;
  backLabel?: string;
  children?: ReactNode;
}

export function AccountForm({
  submitLabel,
  onSubmit,
  onBack,
  backLabel = 'Back',
  children,
}: AccountFormProps) {
  const [pending, setPending] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  const submit = async () => {
    setPending(true);
    setRefusal(null);
    try {
      await onSubmit();
    } catch (failure) {
      setRefusal(refusalText(failure));
    } finally {
      setPending(false);
    }
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <Stack gap="sm">
        {children}
        <Refusal>{refusal}</Refusal>
        <Group gap="xs" grow={!onBack}>
          <Button color="violet" type="submit" loading={pending}>
            {submitLabel}
          </Button>
          {onBack && (
            <Button variant="default" type="button" onClick={onBack} disabled={pending}>
              {backLabel}
            </Button>
          )}
        </Group>
      </Stack>
    </form>
  );
}

// tiletopia refuses a new password with fewer characters
const PASSWORD_CHARACTERS = 8;

export function NewPasswordInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (password: string) => void;
}) {
  return (
    <PasswordInput
      label={label}
      description={`${PASSWORD_CHARACTERS} characters or more`}
      autoComplete="new-password"
      minLength={PASSWORD_CHARACTERS}
      required
      withAsterisk={false}
      value={value}
      onChange={(event) => onChange(event.currentTarget.value)}
    />
  );
}

export function CopyField({ label, value }: { label: string; value: string }) {
  return (
    <Group gap="xs" wrap="nowrap" align="flex-end">
      <TextInput
        flex={1}
        label={label}
        value={value}
        readOnly
        onFocus={(event) => event.currentTarget.select()}
      />
      <CopyButton value={value}>
        {({ copied, copy }) => (
          <ActionIcon
            size="lg"
            variant="light"
            color={copied ? 'green' : 'violet'}
            aria-label={`Copy ${label.toLowerCase()}`}
            onClick={copy}
          >
            {copied ? <IconCheck size={16} /> : <IconCopy size={16} />}
          </ActionIcon>
        )}
      </CopyButton>
    </Group>
  );
}
