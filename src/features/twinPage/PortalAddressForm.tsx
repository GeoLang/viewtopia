import { useState } from 'react';
import { Button, Select, Stack, Text, TextInput } from '@mantine/core';
import { addressFailureText, withScheme } from '../dataSources/serviceListing';
import type { CatalogueEntry, PortalSource } from './content';
import { entryFromPortal } from './newEntries';

const PORTAL_TYPES = [
  { value: 'ckan', label: 'CKAN', example: 'https://data.ontario.ca' },
  { value: 'socrata', label: 'Socrata', example: 'https://data.cityofnewyork.us' },
  { value: 'csw', label: 'Catalogue server (CSW)', example: 'https://www.geocat.ch/geonetwork/srv/eng/csw' },
  { value: 'arcgis', label: 'ArcGIS Online or Enterprise', example: 'https://city.maps.arcgis.com' },
] as const satisfies { value: PortalSource['type']; label: string; example: string }[];
type PortalType = (typeof PORTAL_TYPES)[number]['value'];

export function PortalAddressForm({ addEntry }: { addEntry: (entry: CatalogueEntry) => Promise<string> }) {
  const [type, setType] = useState<PortalType>('ckan');
  const [address, setAddress] = useState('');
  const [query, setQuery] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [status, setStatus] = useState<{ text: string; hasFailed: boolean } | null>(null);

  const add = async () => {
    setIsAdding(true);
    setStatus(null);
    try {
      const entry = await entryFromPortal({ kind: 'portal', type, url: withScheme(address), query: query.trim() });
      setStatus({ text: await addEntry(entry), hasFailed: false });
      setAddress('');
      setQuery('');
    } catch (failure) {
      setStatus({ text: addressFailureText(failure), hasFailed: true });
    } finally {
      setIsAdding(false);
    }
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void add();
      }}
    >
      <Stack gap="xs">
        <Select size="xs" label="Kind of portal" allowDeselect={false} data={PORTAL_TYPES} value={type} onChange={(value) => value && setType(value)} />
        <TextInput
          size="xs"
          label="Address of the portal"
          placeholder={PORTAL_TYPES.find(({ value }) => value === type)?.example}
          value={address}
          onChange={(event) => setAddress(event.currentTarget.value)}
        />
        <TextInput
          size="xs"
          label="Search words"
          description="Leave them out to list everything that the map can show."
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
        <Button type="submit" size="xs" color="violet" loading={isAdding} disabled={address.trim() === ''}>
          Add the portal as a folder
        </Button>
        {status && (
          <Text size="xs" c={status.hasFailed ? 'red' : 'dimmed'} data-testid="portal-status">
            {status.text}
          </Text>
        )}
      </Stack>
    </form>
  );
}
