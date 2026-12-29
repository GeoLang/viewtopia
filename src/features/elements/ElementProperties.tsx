import { Divider, Stack, Text } from '@mantine/core';
import { jwtClaims } from '../../lib/jwt';
import type { ElementDetail, ElementProperty } from './elementService';
import { PropertyValueEditor } from './PropertyValueEditor';

function propertySets(
  properties: Record<string, ElementProperty>,
): [string, [string, string, ElementProperty][]][] {
  const sets = new Map<string, [string, string, ElementProperty][]>();
  for (const [key, property] of Object.entries(properties)) {
    const dot = key.indexOf('.');
    const setName = dot === -1 ? 'Other' : key.slice(0, dot);
    const propertyName = dot === -1 ? key : key.slice(dot + 1);
    sets.set(setName, [...(sets.get(setName) ?? []), [key, propertyName, property]]);
  }
  return [...sets.entries()];
}

export function canEditProperties(token: string | null): boolean {
  const role = token ? jwtClaims(token)?.role : null;
  return role === 'editor' || role === 'admin';
}

export function ElementProperties({
  detail,
  canEdit,
  onSave,
}: {
  detail: ElementDetail;
  canEdit: boolean;
  onSave: (key: string, value: string | number | boolean) => Promise<void>;
}) {
  return (
    <Stack gap={4} data-testid="element-properties">
      <Text size="xs" c="white" fw={600}>
        {detail.label ?? detail.id}
      </Text>
      <Text size="xs" c="dimmed">
        {detail.ifcClass}
        {detail.storey ? ` on ${detail.storey}` : ''}
      </Text>
      {propertySets(detail.properties).map(([setName, entries]) => (
        <Stack gap={2} key={setName} data-testid={`element-property-set-${setName}`}>
          <Divider label={setName} labelPosition="left" />
          <dl style={{ margin: 0, fontSize: 'var(--mantine-font-size-xs)' }}>
            {entries.map(([key, name, property]) => (
              <div key={key} style={{ marginBottom: 4 }}>
                <dt style={{ color: 'var(--mantine-color-violet-4)' }}>{name}</dt>
                <dd style={{ margin: 0, color: 'var(--mantine-color-dark-0)', overflowWrap: 'anywhere' }}>
                  {canEdit ? (
                    <PropertyValueEditor name={name} propertyKey={key} property={property} onSave={onSave} />
                  ) : (
                    property.displayValue
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </Stack>
      ))}
    </Stack>
  );
}
