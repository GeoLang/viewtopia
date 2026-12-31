import { Anchor, Spoiler, Text } from '@mantine/core';

export const PUBLIC_TERRAIN_ATTRIBUTION = 'Terrain: Mapzen and its data providers';

const TERMS_URL = 'https://github.com/tilezen/joerd/blob/master/docs/attribution.md';

export const PUBLIC_TERRAIN_ATTRIBUTION_HTML = `<a href="${TERMS_URL}" target="_blank" rel="noopener noreferrer">${PUBLIC_TERRAIN_ATTRIBUTION}</a>`;

// joerd: the wording its attribution page requires
const REQUIRED_CREDITS = [
  'Mapzen',
  'ArcticDEM terrain data DEM(s) were created from DigitalGlobe, Inc., imagery and funded under National Science Foundation awards 1043681, 1559691, and 1542736',
  'Australia terrain data © Commonwealth of Australia (Geoscience Australia) 2017',
  'Austria terrain data © offene Daten Österreichs – Digitales Geländemodell (DGM) Österreich',
  'Canada terrain data contains information licensed under the Open Government Licence – Canada',
  'Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers',
  'Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration',
  'Mexico terrain data source: INEGI, Continental relief, 2016',
  'New Zealand terrain data Copyright 2011 Crown copyright (c) Land Information New Zealand and the New Zealand Government (All rights reserved)',
  'Norway terrain data © Kartverket',
  'United Kingdom terrain data © Environment Agency copyright and/or database right 2015. All rights reserved',
  'United States 3DEP (formerly NED) and global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey',
];

export function TerrainCredit() {
  return (
    <Spoiler maxHeight={20} showLabel="Sources" hideLabel="Hide sources" data-testid="terrain-credit" styles={{ control: { fontSize: 'var(--mantine-font-size-xs)' } }}>
      <Anchor href={TERMS_URL} target="_blank" rel="noopener noreferrer" size="xs">
        {PUBLIC_TERRAIN_ATTRIBUTION}
      </Anchor>
      {REQUIRED_CREDITS.map((credit) => (
        <Text key={credit} size="xs" c="dimmed">
          {credit}
        </Text>
      ))}
    </Spoiler>
  );
}
