import { useState } from 'react';
import { ActionIcon, Stack, Text } from '@mantine/core';
import { IconBooks, IconRefresh } from '@tabler/icons-react';
import { PanelCard, PanelHeader } from '../../components/PanelCard';
import { PanelEmptyState, PanelSkeleton } from '../../components/PanelStates';
import { useProjectsStore } from '../../projects/projectsStore';
import { Catalogue } from './Catalogue';
import { MarkdownText } from './MarkdownText';
import { useTwinDraft } from './useTwinDraft';

function ProjectCatalogue({ projectId }: { projectId: string }) {
  const { content, readProblem } = useTwinDraft(projectId);
  if (readProblem) {
    return (
      <Text size="xs" c="red">
        The catalogue could not be read. {readProblem}
      </Text>
    );
  }
  if (!content) return <PanelSkeleton />;
  const { organisation, title, introduction } = content;
  return (
    <Stack gap="xs">
      <div>
        {organisation && (
          <Text size="xs" c="dimmed">
            {organisation}
          </Text>
        )}
        {title && <Text fw={600}>{title}</Text>}
        <MarkdownText text={introduction} />
      </div>
      <Catalogue content={content} emptyText="This project has no catalogue yet. An editor makes it under Public page in the project menu." />
    </Stack>
  );
}

export function ProjectCataloguePanel({ onClose }: { onClose: () => void }) {
  const [reads, setReads] = useState(0);
  const project = useProjectsStore((s) => s.items.find(({ id }) => id === s.activeProjectId));
  const readAgain = (
    <ActionIcon size="sm" variant="subtle" color="gray" title="Read the catalogue again" aria-label="Read the catalogue again" onClick={() => setReads(reads + 1)}>
      <IconRefresh size={14} />
    </ActionIcon>
  );
  return (
    <PanelCard width={360} maxHeight="80vh" testId="project-catalogue-panel">
      <PanelHeader icon={<IconBooks size={16} />} title="Catalogue" onClose={onClose} actions={project && readAgain} />
      {project ? (
        <ProjectCatalogue key={`${project.id} ${reads}`} projectId={project.id} />
      ) : (
        <PanelEmptyState message="Sign in and open a project to see its catalogue." />
      )}
    </PanelCard>
  );
}
