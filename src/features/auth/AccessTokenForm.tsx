import { useEffect, useState } from 'react';
import { Checkbox, MultiSelect, SimpleGrid, Stack, Switch, Text, Textarea, TextInput, Title } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import {
  type AccessToken,
  type AccessTokenGrant,
  type AssetChoice,
  changeAccessToken,
  createAccessToken,
  searchAssets,
} from './accessTokenApi';
import { AccountForm, Refusal, refusalText } from './AccountForm';

const SCOPES = [
  ['assets:read', 'Load assets and their tiles'],
  ['assets:list', 'List assets'],
  ['assets:limited-list', 'List only the chosen assets'],
  ['assets:write', 'Upload, change and delete assets'],
  ['geocode', 'Search places and coordinate systems'],
  ['labels:read', 'Read labels'],
  ['labels:write', 'Change labels'],
  ['profile:read', 'Read your profile'],
  ['tokens:read', 'List tokens'],
  ['tokens:write', 'Make and change tokens'],
  ['archives:read', 'Download archives'],
  ['archives:write', 'Make and delete archives'],
  ['exports:read', 'Read exports'],
  ['exports:write', 'Export assets'],
  ['catalog:read', 'Read the catalog, STAC and COGs'],
  ['elevation:read', 'Read elevations'],
  ['analysis:run', 'Run analyses'],
  ['renders:read', 'Download rendered maps'],
];

const SEARCH_DELAY_MS = 250;

function AssetPicker({
  chosenIds,
  onChange,
}: {
  chosenIds: number[];
  onChange: (ids: number[]) => void;
}) {
  const [words, setWords] = useState('');
  const [searchedWords] = useDebouncedValue(words.trim(), SEARCH_DELAY_MS);
  const [names, setNames] = useState<ReadonlyMap<number, string>>(new Map());
  const [found, setFound] = useState<AssetChoice[]>([]);
  const [refusal, setRefusal] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    searchAssets(searchedWords)
      .then((assets) => {
        if (stale) return;
        setRefusal(null);
        setFound(assets);
        setNames((known) => new Map([...known, ...assets.map(({ id, name }) => [id, name] as const)]));
      })
      .catch((failure: unknown) => {
        if (!stale) setRefusal(refusalText(failure));
      });
    return () => {
      stale = true;
    };
  }, [searchedWords]);

  const offeredIds = [...new Set([...chosenIds, ...found.map(({ id }) => id)])];
  return (
    <Stack gap={4}>
      <MultiSelect
        label="Assets"
        placeholder="Search by name"
        searchable
        hidePickedOptions
        nothingFoundMessage="No asset with that name"
        // the server already searched, and names can match on several separate words
        filter={({ options }) => options}
        data={offeredIds.map((id) => ({
          value: String(id),
          label: names.has(id) ? `${names.get(id)}, id ${id}` : `Asset ${id}`,
        }))}
        value={chosenIds.map(String)}
        onChange={(values) => onChange(values.map(Number))}
        searchValue={words}
        onSearchChange={setWords}
      />
      <Refusal>{refusal}</Refusal>
    </Stack>
  );
}

function linesOf(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function isSame(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

interface AccessTokenFormProps {
  token: AccessToken | null;
  onSaved: (value: string | undefined) => void;
  onBack: () => void;
}

export function AccessTokenForm({ token, onSaved, onBack }: AccessTokenFormProps) {
  const savedAssetIds = token?.assetIds ?? null;
  const savedUrls = token?.allowedUrls ?? null;
  const savedLastDay = token?.expiration?.slice(0, 10) ?? '';

  const [name, setName] = useState(token?.name ?? '');
  const [scopes, setScopes] = useState(token?.scopes ?? ['assets:read']);
  const [isLimited, setIsLimited] = useState(savedAssetIds !== null);
  const [assetIds, setAssetIds] = useState(savedAssetIds ?? []);
  const [urls, setUrls] = useState((savedUrls ?? []).join('\n'));
  const [lastDay, setLastDay] = useState(savedLastDay);

  const save = async () => {
    if (scopes.length === 0) throw new Error('Choose what the token may do.');
    if (isLimited && assetIds.length === 0) throw new Error('Choose at least one asset.');
    const allowedUrls = linesOf(urls);
    const grant: AccessTokenGrant = {
      name,
      scopes,
      assetIds: isLimited ? assetIds : null,
      allowedUrls: allowedUrls.length > 0 ? allowedUrls : null,
      expiration: lastDay ? `${lastDay}T23:59:59Z` : null,
    };
    if (token === null) {
      onSaved((await createAccessToken(grant)).token);
      return;
    }
    const changes: Partial<AccessTokenGrant> = { name, scopes };
    // tiletopia makes a new value for a change of any of these three
    if (!isSame(grant.assetIds, savedAssetIds)) changes.assetIds = grant.assetIds;
    if (!isSame(grant.allowedUrls, savedUrls)) changes.allowedUrls = grant.allowedUrls;
    if (lastDay !== savedLastDay) changes.expiration = grant.expiration;
    onSaved((await changeAccessToken(token.id, changes)).token);
  };

  return (
    <Stack gap="xs">
      <Title order={5} style={{ overflowWrap: 'anywhere' }}>
        {token ? `Change ${token.name}` : 'New token'}
      </Title>
      <AccountForm submitLabel={token ? 'Save' : 'Make token'} onSubmit={save} onBack={onBack}>
        <TextInput
          label="Name"
          required
          withAsterisk={false}
          maxLength={120}
          autoFocus
          value={name}
          onChange={(event) => setName(event.currentTarget.value)}
        />
        <Checkbox.Group label="The token may" value={scopes} onChange={setScopes}>
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs" verticalSpacing={6} mt={6}>
            {SCOPES.map(([scope, label]) => (
              <Checkbox key={scope} value={scope} label={label} color="violet" size="xs" />
            ))}
          </SimpleGrid>
        </Checkbox.Group>
        <Switch
          label="Only chosen assets"
          color="violet"
          checked={isLimited}
          onChange={(event) => setIsLimited(event.currentTarget.checked)}
        />
        {isLimited ? (
          <AssetPicker chosenIds={assetIds} onChange={setAssetIds} />
        ) : (
          <Text size="xs" c="dimmed">The token covers every asset you own.</Text>
        )}
        <Textarea
          label="Allowed pages"
          description="One address a line, such as https://example.com. Empty allows every page."
          autosize
          minRows={2}
          value={urls}
          onChange={(event) => setUrls(event.currentTarget.value)}
        />
        <TextInput
          type="date"
          label="Last day it works (UTC)"
          description="Empty never ends."
          min={new Date().toISOString().slice(0, 10)}
          maw={220}
          value={lastDay}
          onChange={(event) => setLastDay(event.currentTarget.value)}
        />
        {token && (
          <Text size="xs" c="dimmed">
            A change of the assets, the allowed pages or the last day makes a new value and stops
            the old one.
          </Text>
        )}
      </AccountForm>
    </Stack>
  );
}
