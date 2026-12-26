import { useEffect, useMemo, useState } from 'react';
import { Badge, Button, FileButton, Group, Loader, Stack, Text, UnstyledButton } from '@mantine/core';
import { IconFileCheck } from '@tabler/icons-react';
import { useElementStore } from '../features/elements/store';
import { AddPropertyForm, type AddProperty } from './AddPropertyForm';
import type { IdsFailedRequirement, IdsReport, IdsSpecificationCheck } from './checkIds';
import { ElementList } from './ElementList';
import { SEE_THROUGH } from '../features/elements/changeColors';
import { isRoom, type IfcElement } from './ifcElements';
import type { IdsCheckState } from './useIdsCheck';

const PASSED_COLOR = '#2f9e44';
const FAILED_COLOR = '#e03131';

type ElementByExpressId = ReadonlyMap<number, IfcElement>;

function elementsOf(expressIds: number[], byExpressId: ElementByExpressId): IfcElement[] {
  return expressIds.flatMap((expressId) => byExpressId.get(expressId) ?? []);
}

function FailedRequirement({
  requirement: { title, failed, addableProperty },
  byExpressId,
  onAddProperty,
}: {
  requirement: IdsFailedRequirement;
  byExpressId: ElementByExpressId;
  onAddProperty: AddProperty;
}) {
  const elements = elementsOf(failed.map(({ expressId }) => expressId), byExpressId);
  const noteById = new Map(
    failed.flatMap(({ expressId, reason }): [string, string][] => {
      const element = byExpressId.get(expressId);
      return element ? [[element.id, reason]] : [];
    }),
  );
  const notListed = failed.filter(({ expressId }) => !byExpressId.has(expressId));
  return (
    <Stack gap={4} data-testid="ids-failed-requirement">
      <Text size="xs" fw={600} style={{ overflowWrap: 'anywhere' }}>
        {title}: {failed.length} failed
      </Text>
      {addableProperty && (
        <AddPropertyForm
          missing={elements}
          propertyKey={addableProperty.key}
          exampleValue={addableProperty.exampleValue}
          onAddProperty={onAddProperty}
        />
      )}
      <ElementList elements={elements} noteById={noteById} />
      {notListed.map(({ expressId, name, reason }) => (
        <Text key={expressId} size="xs">
          {name} (#{expressId}): {reason}
        </Text>
      ))}
    </Stack>
  );
}

function Specification({
  specification,
  open,
  onToggle,
  byExpressId,
  onAddProperty,
}: {
  specification: IdsSpecificationCheck;
  open: boolean;
  onToggle: () => void;
  byExpressId: ElementByExpressId;
  onAddProperty: AddProperty;
}) {
  const { name, passed, passedExpressIds, applicableCount, note, failedRequirements } = specification;
  return (
    <Stack gap={4} data-testid="ids-specification">
      <UnstyledButton onClick={onToggle} aria-expanded={open}>
        <Group gap={6} wrap="nowrap" align="flex-start">
          <Badge size="xs" variant="light" color={passed ? 'green' : 'red'} style={{ flexShrink: 0 }}>
            {passed ? 'pass' : 'fail'}
          </Badge>
          <Text size="xs" flex={1}>
            {name}
          </Text>
          <Text size="xs" c="dimmed" style={{ whiteSpace: 'nowrap' }}>
            {passedExpressIds.length} of {applicableCount}
          </Text>
        </Group>
      </UnstyledButton>
      {open && (
        <Stack gap="xs" pl="xs">
          {note && (
            <Text size="xs" c="yellow">
              {note}
            </Text>
          )}
          {failedRequirements.map((requirement) => (
            <FailedRequirement
              key={requirement.id}
              requirement={requirement}
              byExpressId={byExpressId}
              onAddProperty={onAddProperty}
            />
          ))}
          {passed && (
            <Text size="xs" c="dimmed">
              {applicableCount === 0 ? 'No element matches this rule.' : 'Every element this rule applies to passes.'}
            </Text>
          )}
        </Stack>
      )}
    </Stack>
  );
}

function Report({
  report,
  elements,
  onAddProperty,
}: {
  report: IdsReport;
  elements: IfcElement[];
  onAddProperty: AddProperty;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const byExpressId = useMemo(() => new Map(elements.map((element) => [element.expressId, element])), [elements]);
  const { title, mistakesInTheIds, specifications } = report;
  const passedCount = specifications.filter(({ passed }) => passed).length;

  useEffect(() => {
    const painted = openId === null ? specifications : specifications.filter(({ id }) => id === openId);
    const passed = painted.flatMap(({ passedExpressIds }) => passedExpressIds);
    const failed = painted.flatMap(({ failedRequirements }) =>
      failedRequirements.flatMap((requirement) => requirement.failed.map(({ expressId }) => expressId)),
    );
    useElementStore.getState().setColorById(
      new Map([
        ...elements.map((element): [string, string] => [element.id, SEE_THROUGH]),
        ...elementsOf(passed, byExpressId).map((element): [string, string] => [
          element.id,
          isRoom(element) ? SEE_THROUGH : PASSED_COLOR,
        ]),
        ...elementsOf(failed, byExpressId).map((element): [string, string] => [element.id, FAILED_COLOR]),
      ]),
    );
  }, [specifications, openId, elements, byExpressId]);

  return (
    <Stack gap="xs" data-testid="ids-report">
      <Text size="sm" fw={600}>
        {title}
      </Text>
      <Text size="xs" c={passedCount === specifications.length ? 'green' : 'red'} data-testid="ids-summary">
        {passedCount} of {specifications.length} rules pass
      </Text>
      {mistakesInTheIds.length > 0 && (
        <Stack gap={0} data-testid="ids-mistakes">
          <Text size="xs" c="yellow">
            The IDS file has mistakes, so its results may be wrong:
          </Text>
          {mistakesInTheIds.map((mistake) => (
            <Text key={mistake} size="xs" c="yellow">
              {mistake}
            </Text>
          ))}
        </Stack>
      )}
      {specifications.map((specification) => (
        <Specification
          key={specification.id}
          specification={specification}
          open={openId === specification.id}
          onToggle={() => setOpenId(openId === specification.id ? null : specification.id)}
          byExpressId={byExpressId}
          onAddProperty={onAddProperty}
        />
      ))}
    </Stack>
  );
}

export function IdsCheck({
  elements,
  state: { idsFileName, checking, report, failure },
  onOpenIds,
  onOpenSampleIds,
  onAddProperty,
  onReportFailures,
}: {
  elements: IfcElement[];
  state: IdsCheckState;
  onOpenIds: (file: File) => void;
  onOpenSampleIds: (() => void) | null;
  onAddProperty: AddProperty;
  onReportFailures: () => void;
}) {
  return (
    <Stack gap="xs">
      <Text size="xs" c="dimmed">
        Check the model against the rules in an IDS file. Elements that pass turn green, and elements that fail turn red. Rooms are drawn only when they fail.
      </Text>
      <FileButton accept=".ids,.xml" onChange={(file) => file && onOpenIds(file)}>
        {(props) => (
          <Button {...props} size="xs" leftSection={<IconFileCheck size={14} />}>
            Open an IDS file
          </Button>
        )}
      </FileButton>
      {onOpenSampleIds && idsFileName === null && (
        <Button size="xs" variant="light" onClick={onOpenSampleIds}>
          Use the sample house's IDS
        </Button>
      )}
      {checking && (
        <Group gap="xs" data-testid="ids-checking">
          <Loader size="xs" />
          <Text size="xs" c="dimmed">
            Checking against {idsFileName}
          </Text>
        </Group>
      )}
      {failure && (
        <Text size="xs" c="red" data-testid="ids-failure">
          {idsFileName}: {failure}
        </Text>
      )}
      {report && <Report key={idsFileName} report={report} elements={elements} onAddProperty={onAddProperty} />}
      {report?.specifications.some(({ passed }) => !passed) && (
        <Button size="xs" variant="light" onClick={onReportFailures}>
          Report the failures as issues
        </Button>
      )}
    </Stack>
  );
}
