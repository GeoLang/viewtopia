import { useState } from 'react';
import { Anchor, Button, Group, Select, Stack, Text } from '@mantine/core';
import { StatisticsChoices } from '../statistics/StatisticsChoices';
import type { OpenDataFile, OpenDataset } from './openData';

interface DatasetRowProps {
  dataset: OpenDataset;
  buttonText: string;
  isAdding: boolean;
  isDisabled?: boolean;
  onAdd: (file: OpenDataFile) => void;
}

export function DatasetRow({ dataset, buttonText, isAdding, isDisabled, onAdd }: DatasetRowProps) {
  const [fileIndex, setFileIndex] = useState(0);
  const [isChoosing, setIsChoosing] = useState(false);
  const { title, place, publisher, summary, licence, pageUrl, files, openTable } = dataset;
  return (
    <Stack gap={2} data-testid="open-dataset">
      <Group gap="xs" wrap="nowrap" justify="space-between">
        {pageUrl === null ? (
          <Text size="sm" lineClamp={1} title={title}>
            {title}
          </Text>
        ) : (
          <Anchor size="sm" lineClamp={1} href={pageUrl} target="_blank" rel="noreferrer">
            {title}
          </Anchor>
        )}
        {openTable ? (
          <Button size="compact-xs" color="violet" variant="light" style={{ flexShrink: 0 }} aria-label={`Choose values of ${title}`} onClick={() => setIsChoosing(!isChoosing)}>
            {isChoosing ? 'Close' : 'Choose'}
          </Button>
        ) : (
          <Button size="compact-xs" color="violet" style={{ flexShrink: 0 }} loading={isAdding} disabled={isDisabled} aria-label={`${buttonText} ${title}`} onClick={() => onAdd(files[fileIndex])}>
            {buttonText}
          </Button>
        )}
      </Group>
      <Text size="xs" c="dimmed" truncate>
        {publisher && publisher !== place ? `${place}, ${publisher}` : place}
      </Text>
      {summary && (
        <Text size="xs" c="dimmed" lineClamp={2}>
          {summary}
        </Text>
      )}
      {licence && (
        <Text size="xs" c="dimmed" lineClamp={2} title={licence}>
          Use: {licence}
        </Text>
      )}
      {files.length === 1 && !['Rows', place].includes(files[0].label) && (
        <Text size="xs" c="dimmed" truncate>
          {files[0].label}
        </Text>
      )}
      {files.length > 1 && (
        <Select
          size="xs"
          aria-label={`File of ${title}`}
          allowDeselect={false}
          data={files.map(({ label }, index) => ({ value: String(index), label }))}
          value={String(fileIndex)}
          onChange={(chosen) => setFileIndex(Number(chosen))}
        />
      )}
      {openTable && isChoosing && <StatisticsChoices officeName={place} openTable={openTable} />}
    </Stack>
  );
}
