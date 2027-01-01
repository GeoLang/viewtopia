import { useEffect, useRef, useState } from 'react';
import { ActionIcon, Anchor, Box, Button, Center, Flex, Group, Loader, MantineProvider, Paper, Stack, Text, v8CssVariablesResolver } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { ModalsProvider } from '@mantine/modals';
import { Notifications, notifications } from '@mantine/notifications';
import { IconBooks, IconListDetails, IconStack2, IconX } from '@tabler/icons-react';
import { ErrorBoundary } from '../../components/ErrorBoundary';
import { MapCard } from '../../components/MapCard';
import { BESIDE_MAP_CARD } from '../../components/PanelCard';
import { ToolPanels } from '../../components/ToolPanels';
import { ViewerArea } from '../../components/ViewerArea';
import { GEOLANG_WEBSITE_URL } from '../../lib/deployment';
import { fullViewerUrl, isEmbedRequested } from '../../lib/embedMode';
import { useAppStore } from '../../store/app';
import { useFeaturePickerStore } from '../../store/featurePicker';
import { MOBILE_QUERY, theme } from '../../theme';
import { Catalogue } from './Catalogue';
import { parseTwinPage, type Story, type StoryStep, type TwinPageContent } from './content';
import { MarkdownText } from './MarkdownText';
import { SOME_LAYERS_NOT_AVAILABLE } from './notAvailableText';
import { showStartView } from './savedViews';
import { StoryList, StoryPlayer, useStepOnMap } from './StoryPlayer';

const NOT_FOUND = 404;

async function readPublishedPage(address: string): Promise<TwinPageContent> {
  const response = await fetch(`/api/v1/twin-pages/${address}`, { credentials: 'omit' });
  if (response.status === NOT_FOUND) throw new Error('There is no page at this address. It may have been taken down.');
  if (!response.ok) throw new Error(`The page could not be loaded (HTTP ${response.status}).`);
  return parseTwinPage(await response.json());
}

function MadeWithGeoLang() {
  return (
    <Anchor href={GEOLANG_WEBSITE_URL} target="_blank" rel="noopener" size="xs" c="dimmed" style={{ flexShrink: 0 }}>
      Made with GeoLang
    </Anchor>
  );
}

function PageHeader({ address, content: { logo, organisation, title } }: { address: string; content: TwinPageContent }) {
  return (
    <Group component="header" wrap="nowrap" gap="sm" px="sm" py={6} style={{ borderBottom: '1px solid var(--mantine-color-dark-5)' }}>
      {logo && (
        <img src={`/api/v1/twin-pages/${address}/files/${logo}`} alt={organisation} style={{ maxHeight: 36, maxWidth: 140, flexShrink: 0 }} />
      )}
      <Stack gap={0} miw={0} flex={1}>
        {organisation && (
          <Text size="xs" c="dimmed" truncate>
            {organisation}
          </Text>
        )}
        <Text component="h1" fw={600} truncate>
          {title}
        </Text>
      </Stack>
      <MadeWithGeoLang />
    </Group>
  );
}

function EmbedFooter() {
  return (
    <Group component="footer" justify="space-between" px="sm" py={4} style={{ borderTop: '1px solid var(--mantine-color-dark-5)' }}>
      <MadeWithGeoLang />
      <Anchor href={fullViewerUrl()} target="_blank" rel="noopener" size="xs" c="violet.4">
        Open the full page
      </Anchor>
    </Group>
  );
}

function Introduction({ text, onClose }: { text: string; onClose: () => void }) {
  return (
    <Paper p="xs" radius="md" mb="xs" bg="dark.6" c="inherit" data-testid="twin-page-introduction" display="flex" style={{ gap: 8 }}>
      <Box flex={1} miw={0}>
        <MarkdownText text={text} />
      </Box>
      <ActionIcon size="sm" variant="subtle" color="gray" aria-label="Close the introduction" onClick={onClose}>
        <IconX size={14} />
      </ActionIcon>
    </Paper>
  );
}

function useStartView(content: TwinPageContent): void {
  const isShown = useRef(false);
  useEffect(() => {
    if (!content.start || isShown.current) return;
    isShown.current = true;
    void showStartView(content, content.start).then((problems) => {
      if (problems.length === 0) return;
      notifications.show({ title: SOME_LAYERS_NOT_AVAILABLE, message: problems.join(' '), color: 'yellow' });
    });
  }, [content]);
}

function PageOnMap({ address, content }: { address: string; content: TwinPageContent }) {
  const isPhone = useMediaQuery(MOBILE_QUERY, false, { getInitialValueInEffect: false });
  const [isCatalogueOpen, setIsCatalogueOpen] = useState(true);
  const [isIntroductionOpen, setIsIntroductionOpen] = useState(content.introduction.trim() !== '');
  const [story, setStory] = useState<Story | null>(null);
  const { shown, show } = useStepOnMap(content);
  const side = useRef<HTMLDivElement>(null);
  const togglePanel = useAppStore((s) => s.togglePanel);
  const isEmbedded = isEmbedRequested();
  useStartView(content);

  const goTo = (step: StoryStep) => {
    void show(step);
    side.current?.scrollTo({ top: 0 });
  };
  const play = (chosen: Story) => {
    setStory(chosen);
    goTo(chosen.steps[0]);
  };
  const playing = story && shown ? { story, shown } : null;
  const sideTitle = playing ? 'Story' : 'Catalogue';

  useEffect(() => useFeaturePickerStore.getState().setEnabled(true), []);

  return (
    <Flex direction="column" h="100dvh" bg="dark.7" c="dark.0">
      {!isEmbedded && <PageHeader address={address} content={content} />}
      <Flex direction={isPhone ? 'column-reverse' : 'row'} flex={1} mih={0}>
        {isCatalogueOpen && (
          <Box
            ref={side}
            component="aside"
            aria-label={sideTitle}
            p="sm"
            style={{ overflowY: 'auto', flexShrink: 0, ...(isPhone ? { height: '45%' } : { width: 320 }) }}
          >
            <Group justify="space-between" mb="xs">
              <Text fw={600} size="sm">
                {sideTitle}
              </Text>
              <ActionIcon
                size="sm"
                variant="subtle"
                color="gray"
                aria-label={playing ? 'Close the story' : 'Close the catalogue'}
                onClick={() => (playing ? setStory(null) : setIsCatalogueOpen(false))}
              >
                <IconX size={14} />
              </ActionIcon>
            </Group>
            {playing ? (
              <StoryPlayer {...playing} onGoTo={goTo} />
            ) : (
              <>
                {isIntroductionOpen && <Introduction text={content.introduction} onClose={() => setIsIntroductionOpen(false)} />}
                <StoryList stories={content.stories} onPlay={play} />
                <Catalogue content={content} emptyText="There is nothing in the catalogue at the moment." />
              </>
            )}
          </Box>
        )}
        <Flex component="main" direction="column" flex={1} miw={0} mih={0} pos="relative">
          {!isPhone && <MapCard />}
          <Group gap="xs" style={{ position: 'absolute', top: 8, left: isPhone ? 8 : BESIDE_MAP_CARD, zIndex: 180 }}>
            {!isCatalogueOpen && (
              <Button size="xs" variant="default" leftSection={<IconBooks size={14} />} onClick={() => setIsCatalogueOpen(true)}>
                Catalogue
              </Button>
            )}
            {isPhone && (
              <>
                <Button size="xs" variant="default" leftSection={<IconStack2 size={14} />} onClick={() => togglePanel('layers')}>
                  Layers
                </Button>
                <Button size="xs" variant="default" leftSection={<IconListDetails size={14} />} onClick={() => togglePanel('legend')}>
                  Legend
                </Button>
              </>
            )}
          </Group>
          <ErrorBoundary fallbackMessage="Map viewer encountered an error">
            <ViewerArea />
          </ErrorBoundary>
          <ToolPanels />
        </Flex>
      </Flex>
      {isEmbedded && <EmbedFooter />}
    </Flex>
  );
}

function PublishedPage({ address }: { address: string }) {
  const [content, setContent] = useState<TwinPageContent | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let isCurrent = true;
    readPublishedPage(address).then(
      (read) => {
        if (!isCurrent) return;
        if (read.title) document.title = read.title;
        // a viewer that is not on screen at the start is not loaded
        if (read.start) useAppStore.setState({ renderer: read.start.renderer, basemap: read.start.basemap });
        setContent(read);
      },
      (failure: unknown) => {
        if (isCurrent) setProblem(failure instanceof Error ? failure.message : String(failure));
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [address]);

  if (content) return <PageOnMap address={address} content={content} />;
  return (
    <Center h="100dvh" bg="dark.7" p="md">
      {problem ? <Text c="dark.0">{problem}</Text> : <Loader color="violet" />}
    </Center>
  );
}

export function TwinPage({ address }: { address: string }) {
  return (
    <MantineProvider theme={theme} cssVariablesResolver={v8CssVariablesResolver} defaultColorScheme="dark">
      <Notifications position="top-right" />
      <ModalsProvider>
        <PublishedPage address={address} />
      </ModalsProvider>
    </MantineProvider>
  );
}
