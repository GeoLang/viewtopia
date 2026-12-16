import { useState } from 'react';
import { SegmentedControl, Stack } from '@mantine/core';
import { useElementStore } from '../features/elements/store';
import type { AddProperty } from './AddPropertyForm';
import { IdsCheck } from './IdsCheck';
import type { IfcElement } from './ifcElements';
import { PropertyCheck } from './PropertyCheck';
import type { IdsCheckState } from './useIdsCheck';

export function CheckTab({
  elements,
  idsCheck,
  onOpenIds,
  onOpenSampleIds,
  onAddProperty,
  onReportFailures,
}: {
  elements: IfcElement[];
  idsCheck: IdsCheckState;
  onOpenIds: (file: File) => void;
  onOpenSampleIds: (() => void) | null;
  onAddProperty: AddProperty;
  onReportFailures: () => void;
}) {
  const [checked, setChecked] = useState('ids');
  return (
    <Stack gap="xs">
      <SegmentedControl
        size="xs"
        fullWidth
        value={checked}
        onChange={(next) => {
          useElementStore.getState().setColorById(null);
          setChecked(next);
        }}
        data={[
          { value: 'ids', label: 'IDS file' },
          { value: 'property', label: 'One property' },
        ]}
      />
      {checked === 'ids' ? (
        <IdsCheck
          elements={elements}
          state={idsCheck}
          onOpenIds={onOpenIds}
          onOpenSampleIds={onOpenSampleIds}
          onAddProperty={onAddProperty}
          onReportFailures={onReportFailures}
        />
      ) : (
        <PropertyCheck elements={elements} onAddProperty={onAddProperty} />
      )}
    </Stack>
  );
}
