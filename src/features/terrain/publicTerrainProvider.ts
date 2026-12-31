import {
  Credit,
  CustomHeightmapTerrainProvider,
  GeographicTilingScheme,
  Math as CesiumMath,
  TileAvailability,
} from 'cesium';
import { loadGeoid } from './geoid';
import {
  DEEPEST_PUBLIC_ZOOM,
  heightsAboveSeaLevel,
  MERCATOR_LATITUDE_LIMIT,
  type Position,
} from './publicHeights';
import { PUBLIC_TERRAIN_ATTRIBUTION_HTML } from './TerrainCredit';

const POSTS_PER_SIDE = 65;
const MOST_REQUESTS = 12;

const tilingScheme = new GeographicTilingScheme();

function postsOf(x: number, y: number, level: number): Position[] {
  const { west, south, east, north } = tilingScheme.tileXYToRectangle(x, y, level);
  return Array.from({ length: POSTS_PER_SIDE ** 2 }, (_, post) => {
    const fromWest = (post % POSTS_PER_SIDE) / (POSTS_PER_SIDE - 1);
    const fromNorth = Math.floor(post / POSTS_PER_SIDE) / (POSTS_PER_SIDE - 1);
    return [
      CesiumMath.toDegrees(CesiumMath.lerp(west, east, fromWest)),
      CesiumMath.toDegrees(CesiumMath.lerp(north, south, fromNorth)),
    ];
  });
}

async function heightsAboveEllipsoid(x: number, y: number, level: number): Promise<Float32Array> {
  const posts = postsOf(x, y, level);
  // geographic level n has the post spacing of the cells of web mercator zoom n - 1
  const zoom = Math.max(0, level - 1);
  const [metersToSeaLevel, heights] = await Promise.all([
    loadGeoid(),
    heightsAboveSeaLevel(
      posts.map(([longitude, latitude]) => [
        longitude,
        CesiumMath.clamp(latitude, -MERCATOR_LATITUDE_LIMIT, MERCATOR_LATITUDE_LIMIT),
      ]),
      zoom,
    ),
  ]);
  return Float32Array.from(heights, (height, post) => {
    const aboveSeaLevel = Number.isNaN(height) ? 0 : height;
    return aboveSeaLevel + metersToSeaLevel(...posts[post]);
  });
}

function everyTile(): TileAvailability {
  const deepestLevel = DEEPEST_PUBLIC_ZOOM + 1;
  const availability = new TileAvailability(tilingScheme, deepestLevel);
  for (let level = 0; level <= deepestLevel; level += 1) {
    const lastColumn = tilingScheme.getNumberOfXTilesAtLevel(level) - 1;
    const lastRow = tilingScheme.getNumberOfYTilesAtLevel(level) - 1;
    availability.addAvailableTileRange(level, 0, 0, lastColumn, lastRow);
  }
  return availability;
}

class PublicTerrainProvider extends CustomHeightmapTerrainProvider {
  override readonly availability = everyTile();

  override getTileDataAvailable(x: number, y: number, level: number): boolean {
    return this.availability.isTileAvailable(level, x, y);
  }
}

export function publicTerrainProvider(): CustomHeightmapTerrainProvider {
  let requests = 0;
  return new PublicTerrainProvider({
    tilingScheme,
    width: POSTS_PER_SIDE,
    height: POSTS_PER_SIDE,
    credit: new Credit(PUBLIC_TERRAIN_ATTRIBUTION_HTML, true),
    callback: (x, y, level) => {
      // cesium asks again in a later frame, for the tiles that are in view then
      if (requests >= MOST_REQUESTS) return undefined;
      requests += 1;
      return heightsAboveEllipsoid(x, y, level).finally(() => {
        requests -= 1;
      });
    },
  });
}
