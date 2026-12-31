import { useState } from 'react';
import { Anchor, Badge, Box, Button, Divider, Group, Image, SegmentedControl, Stack, Text, TextInput } from '@mantine/core';
import { IconSearch } from '@tabler/icons-react';
import type { ImportStatus } from '../../lib/importFiles';
import { ARCGIS_ONLINE, linkedItem, portalItemProject, type PortalItem } from '../gisProject/portalItem';
import {
  PORTAL_ITEM_TYPES,
  portalAddress,
  searchPortal,
  type FoundItem,
  type FoundItems,
  type PortalItemType,
} from '../gisProject/portalSearch';
import { useGisProjectStore } from '../gisProject/store';

const TYPES_OF_KIND: Record<string, PortalItemType[]> = {
  All: ['Web Map', 'Web Scene', 'Feature Service', 'Scene Service'],
  Maps: ['Web Map'],
  '3D': ['Web Scene', 'Scene Service'],
  Layers: ['Feature Service'],
};

interface FoundItemRowProps {
  item: FoundItem;
  isOpening: boolean;
  isDisabled: boolean;
  onAdd: () => void;
}

function FoundItemRow({ item, isOpening, isDisabled, onAdd }: FoundItemRowProps) {
  return (
    <Group gap="xs" wrap="nowrap" align="flex-start" data-testid="arcgis-item">
      <Box w={90} h={60} bg="dark.6" style={{ flexShrink: 0, borderRadius: 4, overflow: 'hidden' }}>
        {item.pictureUrl && <Image src={item.pictureUrl} alt="" w={90} h={60} fit="cover" />}
      </Box>
      <Stack gap={2} flex={1} style={{ minWidth: 0 }}>
        <Anchor size="sm" lineClamp={1} href={`${item.portal}/home/item.html?id=${item.id}`} target="_blank" rel="noreferrer">
          {item.title}
        </Anchor>
        <Group gap={6} wrap="nowrap">
          <Badge size="xs" variant="light" color="gray" style={{ flexShrink: 0 }}>
            {PORTAL_ITEM_TYPES[item.type]}
          </Badge>
          <Text size="xs" c="dimmed" truncate>
            {item.owner}
          </Text>
        </Group>
        {item.summary && (
          <Text size="xs" c="dimmed" lineClamp={2}>
            {item.summary}
          </Text>
        )}
      </Stack>
      <Button size="compact-xs" color="violet" loading={isOpening} disabled={isDisabled} aria-label={`Add ${item.title}`} onClick={onAdd}>
        Add
      </Button>
    </Group>
  );
}

const reasonOf = (failure: unknown) => (failure instanceof Error ? failure.message : String(failure));

export function ArcgisTab() {
  const [words, setWords] = useState('');
  const [kind, setKind] = useState('All');
  const [portal, setPortal] = useState(ARCGIS_ONLINE);
  const [link, setLink] = useState('');
  const [found, setFound] = useState<FoundItems | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  // the id of a found item, or the pasted link
  const [opening, setOpening] = useState<string | null>(null);
  const [status, setStatus] = useState<ImportStatus | null>(null);

  const search = async (searchedKind: string, start = 1) => {
    if (words.trim() === '') return;
    setIsSearching(true);
    setStatus(null);
    try {
      const page = await searchPortal({ portal: portalAddress(portal), words: words.trim(), types: TYPES_OF_KIND[searchedKind], start });
      setFound((earlier) => (start > 1 && earlier ? { ...page, items: [...earlier.items, ...page.items] } : page));
    } catch (failure) {
      setStatus({ text: `The search failed: ${reasonOf(failure)}`, failed: true });
    } finally {
      setIsSearching(false);
    }
  };

  const open = async (key: string, itemOf: () => PortalItem) => {
    setOpening(key);
    setStatus(null);
    try {
      const project = await portalItemProject(itemOf());
      await useGisProjectStore.getState().open(project, []);
      setStatus({ text: `${project.maps[0].name}: opened, the report lists its layers`, failed: false });
    } catch (failure) {
      setStatus({ text: reasonOf(failure), failed: true });
    } finally {
      setOpening(null);
    }
  };

  return (
    <Stack gap="xs">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void search(kind);
        }}
      >
        <Group gap="xs" align="flex-end" wrap="nowrap">
          <TextInput
            flex={1}
            size="xs"
            label="Search public maps, scenes and layers"
            placeholder="Paris buildings"
            leftSection={<IconSearch size={14} />}
            value={words}
            onChange={(event) => setWords(event.currentTarget.value)}
          />
          <Button type="submit" size="xs" color="violet" loading={isSearching} disabled={words.trim() === ''}>
            Search
          </Button>
        </Group>
        <TextInput
          mt="xs"
          size="xs"
          label="Portal"
          description="ArcGIS Online, or the address of an ArcGIS Enterprise portal."
          value={portal}
          onChange={(event) => setPortal(event.currentTarget.value)}
        />
      </form>
      <SegmentedControl
        size="xs"
        data={Object.keys(TYPES_OF_KIND)}
        value={kind}
        onChange={(chosen) => {
          setKind(chosen);
          void search(chosen);
        }}
      />
      {status && (
        <Text size="xs" c={status.failed ? 'red' : 'green'} data-testid="arcgis-status">
          {status.text}
        </Text>
      )}
      {found && (
        <Text size="xs" c="dimmed">
          {found.total === 0 ? 'Nothing found' : `${found.items.length} of ${found.total.toLocaleString()} found`}
        </Text>
      )}
      {found?.items.map((item) => (
        <FoundItemRow
          key={item.id}
          item={item}
          isOpening={opening === item.id}
          isDisabled={opening !== null}
          onAdd={() => void open(item.id, () => item)}
        />
      ))}
      {found?.nextStart && (
        <Button size="xs" variant="default" loading={isSearching} onClick={() => void search(kind, found.nextStart ?? 1)}>
          Show more
        </Button>
      )}
      <Divider label="or" />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void open(link, () => linkedItem(link));
        }}
      >
        <TextInput
          size="xs"
          label="Open a link"
          description="The link of a public map, 3D scene or layer."
          placeholder="https://www.arcgis.com/home/item.html?id=…"
          value={link}
          onChange={(event) => setLink(event.currentTarget.value)}
          rightSectionWidth={64}
          rightSection={
            <Button type="submit" size="compact-xs" color="violet" loading={opening === link && link !== ''} disabled={link.trim() === ''}>
              Open
            </Button>
          }
        />
      </form>
    </Stack>
  );
}
