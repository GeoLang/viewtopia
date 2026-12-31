import { useCallback, useEffect, useRef, useState } from 'react';
import { ActionIcon, Anchor, Button, CopyButton, Group, Stack, Text, TextInput } from '@mantine/core';
import { modals } from '@mantine/modals';
import { IconCheck, IconCopy, IconRefresh } from '@tabler/icons-react';
import { twinPageUrl } from '../../lib/twinPageAddress';
import { embedSnippet } from '../../live/api';
import { getPublicPageStatus, PtolemyRequestError, publishPage, takeDownPage, type PublicPageStatus } from '../../projects/api';
import { entriesIn, type TwinPageContent } from './content';
import { askToMakePublic } from './makePublic';
import { checkAsVisitor, type CheckedEntry, type ClosedSource } from './visitorCheck';

const ADDRESS_PATTERN = /^[a-z0-9-]{3,40}$/;

function failureText(failure: unknown): string {
  if (failure instanceof PtolemyRequestError && failure.status >= 400 && failure.status < 500) return failure.responseText;
  return failure instanceof Error ? failure.message : String(failure);
}

function CopyField({ label, value }: { label: string; value: string }) {
  return (
    <Group gap="xs" align="end" wrap="nowrap">
      <TextInput size="xs" flex={1} label={label} value={value} readOnly />
      <CopyButton value={value}>
        {({ copied, copy }) => (
          <ActionIcon size="lg" variant="default" onClick={copy} title={`Copy ${label.toLowerCase()}`} aria-label={`Copy ${label.toLowerCase()}`}>
            {copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
          </ActionIcon>
        )}
      </CopyButton>
    </Group>
  );
}

interface CheckRowProps {
  checked: CheckedEntry;
  onMadePublic: () => void;
}

function CheckRow({ checked: { entry, problem, closedSource, note }, onMadePublic }: CheckRowProps) {
  const [refusal, setRefusal] = useState<string | null>(null);
  const [isAsking, setIsAsking] = useState(false);

  const makePublic = async (source: ClosedSource) => {
    setRefusal(null);
    setIsAsking(true);
    try {
      if (await askToMakePublic(entry.name, source)) onMadePublic();
    } catch (failure) {
      setRefusal(failureText(failure));
    } finally {
      setIsAsking(false);
    }
  };

  return (
    <Stack gap={2} data-testid="visitor-check-row">
      <Text size="xs" style={{ overflowWrap: 'anywhere' }}>
        <b>{entry.name}</b>: {problem ?? note}
      </Text>
      {closedSource && (
        <Group>
          <Button size="compact-xs" variant="default" loading={isAsking} onClick={() => void makePublic(closedSource)}>
            Make public
          </Button>
        </Group>
      )}
      {refusal && (
        <Text size="xs" c="red">
          {refusal}
        </Text>
      )}
    </Stack>
  );
}

interface VisitorCheck {
  updatedAt: string;
  entries: CheckedEntry[];
}

function CheckResult({ check, onCheckAgain }: { check: VisitorCheck | null; onCheckAgain: () => void }) {
  if (!check) {
    return (
      <Text size="xs" c="dimmed">
        Checking what visitors can open…
      </Text>
    );
  }
  const closed = check.entries.filter(({ problem }) => problem !== null);
  const noted = check.entries.filter(({ note }) => note !== undefined);
  return (
    <Stack gap="xs">
      <Group justify="space-between" wrap="nowrap">
        <Text size="xs" c={closed.length > 0 ? 'orange' : 'green'} data-testid="visitor-check">
          {closed.length > 0
            ? 'Visitors cannot open these entries. Fix or remove them before you publish.'
            : 'Visitors can open every entry.'}
        </Text>
        <ActionIcon size="sm" variant="subtle" color="gray" title="Check again" aria-label="Check again" onClick={onCheckAgain}>
          <IconRefresh size={14} />
        </ActionIcon>
      </Group>
      {[...closed, ...noted].map((checked) => (
        <CheckRow key={checked.entry.id} checked={checked} onMadePublic={onCheckAgain} />
      ))}
    </Stack>
  );
}

interface PublishTabProps {
  projectId: string;
  isOwner: boolean;
  content: TwinPageContent;
  // null while a change is being saved, and before the page was saved for the first time
  updatedAt: string | null;
}

export function PublishTab({ projectId, isOwner, content, updatedAt }: PublishTabProps) {
  const [status, setStatus] = useState<PublicPageStatus | null>(null);
  const [isStatusRead, setIsStatusRead] = useState(false);
  const [typedAddress, setTypedAddress] = useState('');
  const [check, setCheck] = useState<VisitorCheck | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const newestCheck = useRef(0);

  useEffect(() => {
    getPublicPageStatus(projectId).then(
      (read) => {
        setStatus(read);
        setIsStatusRead(true);
      },
      (failure: unknown) => setProblem(failureText(failure)),
    );
  }, [projectId]);

  const runCheck = useCallback(async () => {
    if (updatedAt === null) return;
    newestCheck.current += 1;
    const number = newestCheck.current;
    setCheck(null);
    try {
      const entries = await checkAsVisitor(entriesIn(content.catalogue));
      if (number === newestCheck.current) setCheck({ updatedAt, entries });
    } catch (failure) {
      setProblem(failureText(failure));
    }
  }, [content, updatedAt]);

  useEffect(() => {
    void runCheck();
  }, [runCheck]);

  if (updatedAt === null && !check) {
    return (
      <Text size="xs" c="dimmed">
        Fill in the page and the catalogue first.
      </Text>
    );
  }

  const address = status?.address ?? typedAddress;
  const publishedAt = status?.publishedAt ?? null;
  const url = twinPageUrl(address);
  const isUpToDate = publishedAt !== null && updatedAt !== null && Date.parse(updatedAt) <= Date.parse(publishedAt);
  const isOpenToVisitors = check !== null && check.updatedAt === updatedAt && check.entries.every(({ problem: closed }) => closed === null);
  const canPublish = isOwner && isStatusRead && isOpenToVisitors && !isUpToDate && ADDRESS_PATTERN.test(address);

  const send = async (request: () => Promise<PublicPageStatus>) => {
    setProblem(null);
    setIsSending(true);
    try {
      setStatus(await request());
    } catch (failure) {
      setProblem(failureText(failure));
    } finally {
      setIsSending(false);
    }
  };

  const publish = () => {
    if (!check) throw new Error('the page was not checked');
    void send(() => publishPage(projectId, address, check.updatedAt));
  };

  const askToTakeDown = () =>
    modals.openConfirmModal({
      title: 'Take the page down?',
      children: (
        <Text size="sm">
          Its link stops working within a minute. The address stays with this project, and you can publish the page again. Data that you
          made public stays public.
        </Text>
      ),
      labels: { confirm: 'Take down', cancel: 'Cancel' },
      confirmProps: { color: 'red' },
      onConfirm: () =>
        void send(async () => {
          await takeDownPage(projectId);
          return { address, publishedAt: null };
        }),
    });

  return (
    <Stack gap="xs">
      <TextInput
        size="xs"
        label="Address"
        description={
          status
            ? 'The address cannot be changed after the first publishing.'
            : '3 to 40 lowercase letters, digits and hyphens. It cannot be changed later.'
        }
        value={address}
        readOnly={status !== null}
        disabled={!isOwner}
        error={address !== '' && !ADDRESS_PATTERN.test(address) && 'Use 3 to 40 lowercase letters, digits and hyphens.'}
        onChange={(event) => setTypedAddress(event.currentTarget.value)}
      />
      {publishedAt === null ? (
        <Text size="xs" c="dimmed" data-testid="public-page-status">
          {status ? 'The page is taken down.' : 'The page is not published.'}
        </Text>
      ) : (
        <>
          <Text size="xs" data-testid="public-page-status">
            <Anchor href={url} target="_blank" rel="noopener" inherit>
              Open the public page
            </Anchor>
            {`, published ${new Date(publishedAt).toLocaleString()}. ${isUpToDate ? 'It has all changes.' : 'Later changes are not published yet.'}`}
          </Text>
          <CopyField label="Link" value={url} />
          <CopyField label="Embed code" value={embedSnippet(url)} />
        </>
      )}
      <CheckResult check={check} onCheckAgain={() => void runCheck()} />
      {!isOwner && (
        <Text size="xs" c="dimmed">
          Only an owner of the project can publish.
        </Text>
      )}
      <Group gap="xs">
        <Button size="xs" color="violet" disabled={!canPublish} loading={isSending} onClick={publish}>
          {publishedAt === null ? 'Publish' : 'Publish changes'}
        </Button>
        {isOwner && publishedAt !== null && (
          <Button size="xs" variant="subtle" color="red" disabled={isSending} onClick={askToTakeDown}>
            Take down
          </Button>
        )}
      </Group>
      {problem && (
        <Text size="xs" c="red" data-testid="publish-problem">
          {problem}
        </Text>
      )}
    </Stack>
  );
}
