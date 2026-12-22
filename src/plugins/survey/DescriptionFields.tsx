import { useState } from 'react';
import { Button, Group, Stack, Text, Textarea } from '@mantine/core';
import { type DescriptionClause, readDescription, writeDescription } from '../../overlay/projicio';
import {
  type CourseRow,
  type Deed,
  type PlottedDeed,
  rowsOfDescription,
  traverseInput,
  unitText,
} from './deed';
import { useAction } from './useAction';

const PASSED_OVER_LABELS: Partial<Record<DescriptionClause['reading'], string>> = {
  introduction: 'Before the first course',
  tieCourse: 'From the point of commencement to the point of beginning',
  listHeading: 'Heading of a list',
  remark: 'After the last course',
};

interface DescriptionFieldsProps {
  deed: Deed;
  plotted: PlottedDeed | null;
  onRead: (courses: CourseRow[]) => void;
}

export function DescriptionFields({ deed, plotted, onRead }: DescriptionFieldsProps) {
  const [text, setText] = useState('');
  const [passedOver, setPassedOver] = useState<DescriptionClause[]>([]);
  const { failure, run } = useAction();
  const [isCopied, setIsCopied] = useState(false);

  async function read() {
    const clauses = await readDescription(text, unitText(deed));
    setPassedOver(clauses.filter(({ reading }) => reading in PASSED_OVER_LABELS));
    onRead(rowsOfDescription(clauses));
  }

  async function copy() {
    if (!plotted) return;
    await navigator.clipboard.writeText(await writeDescription(traverseInput(plotted.deed)));
    setIsCopied(true);
  }

  return (
    <Stack gap="xs">
      <Textarea
        size="xs"
        label="Paste description"
        placeholder={'THENCE South 00°16\'00" West, a distance of 450.78 feet; THENCE …'}
        autosize
        minRows={2}
        maxRows={6}
        value={text}
        onChange={(event) => setText(event.currentTarget.value)}
      />
      <Group grow>
        <Button
          size="xs"
          variant="light"
          disabled={!deed.unit || text.trim() === ''}
          onClick={() => void run(read)}
        >
          Read description
        </Button>
        <Button
          size="xs"
          variant="light"
          disabled={!plotted}
          onBlur={() => setIsCopied(false)}
          onClick={() => void run(copy)}
        >
          {isCopied ? 'Copied' : 'Copy description'}
        </Button>
      </Group>
      {failure}
      {passedOver.length > 0 && (
        <Stack gap={2} data-testid="survey-passed-over">
          <Text size="xs" fw={600}>
            Not plotted
          </Text>
          {passedOver.map((clause) => (
            <Text key={clause.text} size="xs" c="dimmed" lineClamp={4} title={clause.text}>
              {PASSED_OVER_LABELS[clause.reading]}: {clause.text}
            </Text>
          ))}
        </Stack>
      )}
    </Stack>
  );
}
