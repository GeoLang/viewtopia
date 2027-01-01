import { Tabs, Text } from '@mantine/core';
import { IconWorldWww } from '@tabler/icons-react';
import { PanelCard, PanelHeader } from '../../components/PanelCard';
import { PanelEmptyState, PanelSkeleton } from '../../components/PanelStates';
import { useProjectsStore } from '../../projects/projectsStore';
import { canEdit } from '../../projects/types';
import { CatalogueTab } from './CatalogueTab';
import { PageTab } from './PageTab';
import { PublishTab } from './PublishTab';
import { StoriesTab } from './StoriesTab';
import { useTwinDraft } from './useTwinDraft';

function PageEditor({ projectId, isOwner }: { projectId: string; isOwner: boolean }) {
  const { content, updatedAt, readProblem, isSaving, save } = useTwinDraft(projectId);
  if (readProblem) {
    return (
      <Text size="xs" c="red">
        The page could not be read. {readProblem}
      </Text>
    );
  }
  if (!content) return <PanelSkeleton />;
  return (
    <Tabs defaultValue="page">
      <Tabs.List mb="xs" grow>
        <Tabs.Tab value="page">Page</Tabs.Tab>
        <Tabs.Tab value="catalogue">Catalogue</Tabs.Tab>
        <Tabs.Tab value="stories">Stories</Tabs.Tab>
        <Tabs.Tab value="publish">Publish</Tabs.Tab>
      </Tabs.List>
      <Tabs.Panel value="page">
        <PageTab projectId={projectId} content={content} isSaving={isSaving} save={save} />
      </Tabs.Panel>
      <Tabs.Panel value="catalogue">
        <CatalogueTab projectId={projectId} content={content} isSaving={isSaving} save={save} />
      </Tabs.Panel>
      <Tabs.Panel value="stories">
        <StoriesTab content={content} isSaving={isSaving} save={save} />
      </Tabs.Panel>
      <Tabs.Panel value="publish" keepMounted={false}>
        <PublishTab projectId={projectId} isOwner={isOwner} content={content} updatedAt={isSaving ? null : updatedAt} />
      </Tabs.Panel>
    </Tabs>
  );
}

export function PublicPagePanel({ onClose }: { onClose: () => void }) {
  const project = useProjectsStore((s) => s.items.find(({ id }) => id === s.activeProjectId));
  return (
    <PanelCard width={420} maxHeight="80vh" testId="public-page-panel">
      <PanelHeader icon={<IconWorldWww size={16} />} title="Public page" onClose={onClose} />
      {project && canEdit(project.role) ? (
        <>
          <Text size="xs" c="dimmed" mb="xs">
            Members of {project.name} see this under Data &gt; Catalogue. Everyone else sees it after an owner publishes it.
          </Text>
          <PageEditor key={project.id} projectId={project.id} isOwner={project.role === 'owner'} />
        </>
      ) : (
        <PanelEmptyState message="Open a project that you can edit." />
      )}
    </PanelCard>
  );
}
