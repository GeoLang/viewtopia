import { useRef, useState } from 'react';
import {
  Badge,
  Button,
  FileButton,
  Group,
  Image,
  SegmentedControl,
  Select,
  Stack,
  Text,
  TextInput,
  Textarea,
  UnstyledButton,
} from '@mantine/core';
import { IconArrowLeft, IconDownload, IconFolderOpen, IconPlus } from '@tabler/icons-react';
import { createBCFComment, createBCFTopic, type BCFHeaderFile, type BCFTopic, type BCFViewpoint } from '@ifc-lite/bcf';
import { saveDownloadedFile } from '../features/coordination/api';
import { componentsOf } from '../features/coordination/viewpoint';
import type { IdsReport } from './checkIds';
import type { IfcElement } from './ifcElements';
import {
  issueOfFailedRule,
  readIssues,
  withOpenedIssues,
  writeIssues,
  type BcfVersion,
} from './issues';
import { captureFailingElements, captureIssueView, sceneAspectRatio, showIssueView, type IssueScene } from './issueViews';

const AUTHOR_STORAGE_KEY = 'viewtopia-ifc-issue-author';
const ISSUE_TYPES = ['Issue', 'Error', 'Request', 'Remark'];
const ISSUE_STATUSES = ['Open', 'In Progress', 'Resolved', 'Closed'];
const BCF_VERSIONS: { value: BcfVersion; label: string }[] = [
  { value: '2.1', label: 'BCF 2.1' },
  { value: '3.0', label: 'BCF 3.0' },
];

function dateText(date: string | undefined): string {
  return date === undefined ? 'no date' : new Date(date).toLocaleString();
}

interface IssueDraft {
  title: string;
  description: string;
  topicType: string;
}

function NewIssueForm({ busy, onSave, onCancel }: { busy: boolean; onSave: (draft: IssueDraft) => void; onCancel: () => void }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [topicType, setTopicType] = useState(ISSUE_TYPES[0]);
  return (
    <Stack gap={4} data-testid="issue-form">
      <Text size="xs" c="dimmed">
        Turn the model to the view you want first. The issue keeps the camera, the selection, hidden elements and cuts.
      </Text>
      <TextInput size="xs" label="Title" value={title} onChange={(event) => setTitle(event.currentTarget.value)} />
      <Textarea
        size="xs"
        label="Description"
        autosize
        minRows={2}
        value={description}
        onChange={(event) => setDescription(event.currentTarget.value)}
      />
      <Select
        size="xs"
        label="Type"
        allowDeselect={false}
        data={ISSUE_TYPES}
        value={topicType}
        onChange={(chosen) => chosen && setTopicType(chosen)}
      />
      <Group gap="xs">
        <Button size="xs" loading={busy} disabled={title.trim() === ''} onClick={() => onSave({ title, description, topicType })}>
          Save the issue
        </Button>
        <Button size="xs" variant="subtle" color="gray" onClick={onCancel}>
          Cancel
        </Button>
      </Group>
    </Stack>
  );
}

function IssueRow({ issue, onOpen }: { issue: BCFTopic; onOpen: () => void }) {
  const picture = issue.viewpoints.find(({ snapshot }) => snapshot !== undefined)?.snapshot;
  return (
    <UnstyledButton onClick={onOpen} data-testid="issue-row">
      <Group gap="xs" wrap="nowrap" align="flex-start">
        {picture && <Image src={picture} alt="" w={72} h={46} fit="cover" radius="sm" style={{ flexShrink: 0 }} />}
        <Stack gap={2} flex={1} miw={0}>
          <Text size="xs" fw={600} style={{ overflowWrap: 'anywhere' }}>
            {issue.title}
          </Text>
          <Group gap={6}>
            {issue.topicStatus && (
              <Badge size="xs" variant="light" color={issue.topicStatus === 'Open' ? 'red' : 'gray'}>
                {issue.topicStatus}
              </Badge>
            )}
            <Text size="xs" c="dimmed">
              {[issue.topicType, issue.comments.length > 0 && (issue.comments.length === 1 ? '1 comment' : `${issue.comments.length} comments`)].filter(Boolean).join(', ')}
            </Text>
          </Group>
        </Stack>
      </Group>
    </UnstyledButton>
  );
}

function IssueDetails({
  issue,
  canWrite,
  onBack,
  onShowView,
  onChangeStatus,
  onAddComment,
  onDelete,
}: {
  issue: BCFTopic;
  canWrite: boolean;
  onBack: () => void;
  onShowView: (viewpoint: BCFViewpoint) => void;
  onChangeStatus: (status: string) => void;
  onAddComment: (text: string) => void;
  onDelete: () => void;
}) {
  const [comment, setComment] = useState('');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  return (
    <Stack gap="xs" data-testid="issue-details">
      <Button
        size="compact-xs"
        variant="subtle"
        leftSection={<IconArrowLeft size={12} />}
        onClick={onBack}
        style={{ alignSelf: 'flex-start' }}
      >
        All issues
      </Button>
      <Text size="sm" fw={600} style={{ overflowWrap: 'anywhere' }}>
        {issue.title}
      </Text>
      <Text size="xs" c="dimmed">
        {[issue.topicType, issue.priority, issue.creationAuthor, dateText(issue.creationDate)].filter(Boolean).join(', ')}
      </Text>
      {issue.description && (
        <Text size="xs" style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>
          {issue.description}
        </Text>
      )}
      {issue.viewpoints.map((viewpoint, index) => (
        <UnstyledButton key={viewpoint.guid} onClick={() => onShowView(viewpoint)} aria-label={`Show view ${index + 1}`}>
          {viewpoint.snapshot ? (
            <Image src={viewpoint.snapshot} alt={`View ${index + 1}`} radius="sm" />
          ) : (
            <Text size="xs" c="violet.4">
              Show view {index + 1}
            </Text>
          )}
        </UnstyledButton>
      ))}
      <Select
        size="xs"
        label="Status"
        allowDeselect={false}
        disabled={!canWrite}
        data={[...new Set([...ISSUE_STATUSES, ...(issue.topicStatus ? [issue.topicStatus] : [])])]}
        value={issue.topicStatus ?? null}
        onChange={(status) => status && onChangeStatus(status)}
      />
      {issue.comments.map(({ guid, author, date, comment: text }) => (
        <Stack key={guid} gap={0} data-testid="issue-comment">
          <Text size="xs" c="dimmed">
            {author ?? 'no author'}, {dateText(date)}
          </Text>
          <Text size="xs" style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>
            {text}
          </Text>
        </Stack>
      ))}
      <Textarea
        size="xs"
        label="Comment"
        autosize
        minRows={2}
        value={comment}
        onChange={(event) => setComment(event.currentTarget.value)}
      />
      <Group gap="xs" justify="space-between">
        <Button
          size="xs"
          variant="light"
          disabled={!canWrite || comment.trim() === ''}
          onClick={() => {
            onAddComment(comment.trim());
            setComment('');
          }}
        >
          Add comment
        </Button>
        <Button
          size="xs"
          variant="subtle"
          color="red"
          onClick={() => (confirmingDelete ? onDelete() : setConfirmingDelete(true))}
        >
          {confirmingDelete ? 'Delete for good' : 'Delete'}
        </Button>
      </Group>
    </Stack>
  );
}

export function IssuesTab({
  scene,
  listed,
  modelName,
  issues,
  idsReport,
  onChangeIssues,
}: {
  scene: IssueScene;
  listed: IfcElement[];
  modelName: string;
  issues: BCFTopic[];
  idsReport: IdsReport | null;
  onChangeIssues: (issues: BCFTopic[]) => void;
}) {
  const [author, setAuthor] = useState(() => localStorage.getItem(AUTHOR_STORAGE_KEY) ?? '');
  const [openGuid, setOpenGuid] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [version, setVersion] = useState<BcfVersion>('2.1');
  const resetFileInput = useRef<() => void>(null);
  const signedAuthor = author.trim();
  const canWrite = signedAuthor !== '' && !busy;
  const open = issues.find(({ guid }) => guid === openGuid);
  const modelTitle = modelName.replace(/\.ifc$/i, '');
  const project = [...scene.elements.byId.values()].find(({ ifcClass }) => ifcClass === 'IfcProject');
  const header: BCFHeaderFile[] = [{ ifcProject: project?.id, filename: modelName, isExternal: true }];
  const titles = new Set(issues.map(({ title }) => title));
  const unreportedRules = idsReport?.specifications.filter(({ passed, name }) => !passed && !titles.has(name)) ?? [];

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setNotice(null);
    setFailure(null);
    try {
      await work();
    } catch (reason) {
      setFailure(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };

  const showView = (viewpoint: BCFViewpoint) =>
    run(async () => {
      const { notInModel } = await showIssueView(viewpoint, scene);
      if (notInModel.length > 0) setNotice(`${notInModel.length} of its elements are not in this model.`);
    });

  const openIssue = (issue: BCFTopic) => {
    setOpenGuid(issue.guid);
    const withCamera = issue.viewpoints.find(
      ({ perspectiveCamera, orthogonalCamera }) => perspectiveCamera ?? orthogonalCamera,
    );
    if (withCamera) void showView(withCamera);
  };

  const saveNewIssue = ({ title, description, topicType }: IssueDraft) =>
    run(async () => {
      const viewpoint = await captureIssueView(scene);
      const topic = createBCFTopic({
        title: title.trim(),
        description: description.trim() || undefined,
        author: signedAuthor,
        topicType,
      });
      onChangeIssues([...issues, { ...topic, header, viewpoints: [viewpoint] }]);
      setWriting(false);
    });

  const reportFailedRules = (report: IdsReport) =>
    run(async () => {
      const idByExpressId = new Map(listed.map(({ expressId, id }) => [expressId, id]));
      const reported: BCFTopic[] = [];
      for (const rule of unreportedRules) {
        const failed = rule.failedRequirements.flatMap((requirement) => requirement.failed);
        const failingIds = new Set(failed.flatMap(({ expressId }) => idByExpressId.get(expressId) ?? []));
        const viewpoint = await captureFailingElements(componentsOf(failingIds), scene);
        reported.push(issueOfFailedRule(rule, { author: signedAuthor, idsTitle: report.title, header, viewpoint }));
      }
      onChangeIssues([...issues, ...reported]);
    });

  const changeIssue = (issue: BCFTopic, changes: Partial<BCFTopic>) => {
    const changed = { ...issue, ...changes, modifiedDate: new Date().toISOString(), modifiedAuthor: signedAuthor };
    onChangeIssues(issues.map((known) => (known.guid === issue.guid ? changed : known)));
  };

  const openFile = (file: File | null) => {
    // browsers fire no change event when the file already in the input is picked again
    resetFileInput.current?.();
    if (!file) return;
    void run(async () => {
      const opened = await readIssues(file, sceneAspectRatio());
      onChangeIssues(withOpenedIssues(issues, opened.issues));
      setNotice([`${file.name} has ${opened.issues.length === 1 ? '1 issue' : `${opened.issues.length} issues`}.`, ...opened.warnings].join(' '));
    });
  };

  const download = () =>
    run(async () => {
      const blob = await writeIssues(issues, { version, projectName: modelTitle });
      saveDownloadedFile({ name: `${modelTitle}.bcf`, blob });
    });

  return (
    <Stack gap="xs" data-testid="ifc-issues">
      <TextInput
        size="xs"
        label="Your name or email"
        description="BCF files name the author of every issue and comment."
        value={author}
        onChange={(event) => {
          setAuthor(event.currentTarget.value);
          localStorage.setItem(AUTHOR_STORAGE_KEY, event.currentTarget.value);
        }}
      />
      {notice && (
        <Text size="xs" c="yellow" data-testid="issue-notice">
          {notice}
        </Text>
      )}
      {failure && (
        <Text size="xs" c="red" data-testid="issue-failure">
          {failure}
        </Text>
      )}
      {open ? (
        <IssueDetails
          key={open.guid}
          issue={open}
          canWrite={canWrite}
          onBack={() => setOpenGuid(null)}
          onShowView={(viewpoint) => void showView(viewpoint)}
          onChangeStatus={(topicStatus) => changeIssue(open, { topicStatus })}
          onAddComment={(comment) =>
            changeIssue(open, { comments: [...open.comments, createBCFComment({ author: signedAuthor, comment })] })
          }
          onDelete={() => {
            setOpenGuid(null);
            onChangeIssues(issues.filter(({ guid }) => guid !== open.guid));
          }}
        />
      ) : (
        <>
          {writing ? (
            <NewIssueForm busy={busy} onSave={(draft) => void saveNewIssue(draft)} onCancel={() => setWriting(false)} />
          ) : (
            <Group gap="xs" grow>
              <Button size="xs" disabled={!canWrite} leftSection={<IconPlus size={14} />} onClick={() => setWriting(true)}>
                New issue
              </Button>
              <FileButton accept=".bcf,.bcfzip" onChange={openFile} resetRef={resetFileInput}>
                {(props) => (
                  <Button {...props} size="xs" variant="light" leftSection={<IconFolderOpen size={14} />}>
                    Open a BCF
                  </Button>
                )}
              </FileButton>
            </Group>
          )}
          {idsReport && unreportedRules.length > 0 && (
            <Button size="xs" variant="light" loading={busy} disabled={!canWrite} onClick={() => void reportFailedRules(idsReport)}>
              {unreportedRules.length === 1
                ? 'Make an issue of the failed IDS rule'
                : `Make issues of the ${unreportedRules.length} failed IDS rules`}
            </Button>
          )}
          {issues.length === 0 && (
            <Text size="xs" c="dimmed">
              There are no issues yet.
            </Text>
          )}
          {issues.map((issue) => (
            <IssueRow key={issue.guid} issue={issue} onOpen={() => openIssue(issue)} />
          ))}
          {issues.length > 0 && (
            <Group gap="xs" wrap="nowrap">
              <SegmentedControl
                size="xs"
                data={BCF_VERSIONS}
                value={version}
                onChange={(chosen) => setVersion(chosen === '3.0' ? '3.0' : '2.1')}
              />
              <Button size="xs" flex={1} loading={busy} color="green" leftSection={<IconDownload size={14} />} onClick={() => void download()}>
                Download
              </Button>
            </Group>
          )}
        </>
      )}
    </Stack>
  );
}
