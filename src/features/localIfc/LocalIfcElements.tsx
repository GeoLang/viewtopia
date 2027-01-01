import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Divider, Group, Stack, Text } from '@mantine/core';
import { IconArrowBackUp, IconDownload } from '@tabler/icons-react';
import { EditableElement, shownElementOf } from '../../ifcPage/ElementDetails';
import { IfcTree } from '../../ifcPage/IfcTree';
import { ModelTabs } from '../../ifcPage/ModelTabs';
import {
  addPropertyTo,
  changeIssues,
  changeOpenIfc,
  changePropertyOf,
  closeOlderIfc,
  downloadChangedIfc,
  openOlderIfc,
  undoEdit,
  type OpenIfcModel,
} from '../../ifcPage/openIfcModels';
import { useIdsCheck } from '../../ifcPage/useIdsCheck';
import { useTiles3dLayerStore } from '../../store/tiles3dLayers';
import { useElementStore } from '../elements/store';
import { LocalIfcPlace } from './LocalIfcPlace';

export function LocalIfcElements({ open, bimControls }: { open: OpenIfcModel; bimControls: ReactNode }) {
  const { layerId, listed, notice, model, older, editCount } = open;
  const placement = useTiles3dLayerStore(({ layers }) => layers.find(({ id }) => id === layerId)?.placement);
  const focused = useElementStore((state) => state.focused);
  const hasHiddenElements = useElementStore((state) => state.hidden.size > 0 || state.isolated !== null);
  const idsCheck = useIdsCheck(open.idsFile, open.latestIfc);
  const [editing, setEditing] = useState(false);
  const shown = focused && shownElementOf(model.elements, older, focused.id);
  const detailsRef = useRef<HTMLDivElement | null>(null);
  const note = notice ?? model.missingGeometry;

  useEffect(
    () => () => {
      // the tabs colour the model, and another model can be the open one by now
      const elements = useElementStore.getState();
      if (elements.model?.layerId === layerId) elements.setColorById(null);
    },
    [layerId],
  );

  useEffect(() => {
    if (focused?.fromScene) detailsRef.current?.scrollIntoView({ block: 'start' });
  }, [focused]);

  return (
    <Stack gap="xs">
      {note && (
        <Text size="xs" c="dimmed">
          {note}
        </Text>
      )}
      {hasHiddenElements && (
        <Button
          size="compact-xs"
          variant="light"
          onClick={() => {
            useElementStore.getState().showHidden();
            useElementStore.getState().endIsolation();
          }}
        >
          Show everything
        </Button>
      )}
      {editCount > 0 && (
        <Group gap="xs" wrap="nowrap">
          <Button
            size="compact-xs"
            variant="light"
            leftSection={<IconArrowBackUp size={12} />}
            onClick={() => undoEdit(layerId)}
          >
            Undo edit
          </Button>
          <Button
            size="compact-xs"
            color="green"
            flex={1}
            leftSection={<IconDownload size={12} />}
            onClick={() => void downloadChangedIfc(open)}
          >
            Download the changed IFC
          </Button>
        </Group>
      )}
      <ModelTabs
        elements={model.elements}
        listed={listed}
        guidedStart={null}
        idsCheck={idsCheck}
        onOpenIds={(idsFile) => changeOpenIfc(layerId, { idsFile })}
        onOpenSampleIds={null}
        modelName={open.name}
        center={model.center}
        issues={open.issues}
        onChangeIssues={(issues) => changeIssues(layerId, issues)}
        older={older}
        onOpenOlder={(file) => void openOlderIfc(layerId, file.name, async () => file)}
        onOpenOlderSample={null}
        onCloseOlder={() => closeOlderIfc(layerId)}
        onAddProperty={(chosen, key, value) => addPropertyTo(layerId, chosen, key, value)}
        tree={
          <Stack gap="xs">
            {bimControls}
            {placement && <LocalIfcPlace open={open} placement={placement} />}
            <IfcTree elements={model.elements} />
          </Stack>
        }
        tabStyle={{ paddingInline: 4, fontSize: 'var(--mantine-font-size-xs)' }}
        maxHeight="55vh"
      />
      {shown && (
        <Stack ref={detailsRef} gap="xs" data-testid="local-ifc-element">
          <Divider label={shown.element.label || shown.element.ifcClass} labelPosition="left" />
          <EditableElement
            {...shown}
            editing={editing}
            onEditing={setEditing}
            onChangeProperty={(element, key, value) => changePropertyOf(layerId, element, key, value)}
          />
        </Stack>
      )}
    </Stack>
  );
}
