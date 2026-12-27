import type { ReadyAsset } from '../../lib/tiletopiaAssets';
import { elementFilter, listMatchingElements, readElementJson, TiletopiaElementService } from '../elements/elementService';
import { valuesFilter, type GroupValues } from '../elements/quantities';
import { isLandXmlFileName } from '../elements/store';

const TIN_SURFACE_CLASS = 'TinSurface';

export type DesignSide = 'top' | 'bottom';

export interface LandXmlSurface {
  assetId: string;
  fileName: string;
  elementId: string;
}

export type UploadedSurface = { terrainId: string } | LandXmlSurface;

export interface ElementsAlongAlignment {
  assetId: string;
  elements: GroupValues;
  side: DesignSide;
  alignmentId: number;
  intervalMetres: number;
}

export interface EarthworksRequest {
  design: ElementsAlongAlignment | UploadedSurface;
  ground: UploadedSurface;
}

export interface EarthworksVolumes {
  cutCubicMetres: number;
  fillCubicMetres: number;
  netCubicMetres: number;
  squareMetres: number;
  squareMetresWithoutGround: number;
}

export interface EarthworksInterval extends EarthworksVolumes {
  from: number;
  to: number;
}

export interface CutAndFillImage {
  west: number;
  south: number;
  east: number;
  north: number;
  darkestMetres: number;
  pngBase64: string;
}

export interface Earthworks {
  cellMetres: number;
  total: EarthworksVolumes;
  intervals: EarthworksInterval[];
  pastTheEnds: EarthworksVolumes;
  groundSquareMetresWithoutDesign: number | null;
  verticalCrsWarning: string | null;
  image: CutAndFillImage;
}

export async function listLandXmlSurfaces(assets: ReadyAsset[]): Promise<LandXmlSurface[]> {
  const surfacesPerFile = await Promise.all(
    assets
      .filter(({ name }) => isLandXmlFileName(name))
      .map(async ({ id: assetId, name: fileName }) => {
        const rows = await listMatchingElements(
          new TiletopiaElementService(assetId),
          elementFilter({ ifcClass: TIN_SURFACE_CLASS }),
        );
        return rows.map(({ id: elementId }) => ({ assetId, fileName, elementId }));
      }),
  );
  return surfacesPerFile.flat();
}

function designQuery(design: EarthworksRequest['design']): Record<string, string> {
  if ('terrainId' in design) return {};
  if ('elementId' in design) return { surface: design.elementId };
  const { elements, side, alignmentId, intervalMetres } = design;
  return {
    filter: JSON.stringify(valuesFilter(elements.key, elements.values)),
    side,
    alignment: String(alignmentId),
    interval: String(intervalMetres),
  };
}

function groundQuery(ground: UploadedSurface): Record<string, string> {
  if ('terrainId' in ground) return { terrain: ground.terrainId };
  return { ground: ground.assetId, groundSurface: ground.elementId };
}

export function earthworksQuery({ design, ground }: EarthworksRequest): Record<string, string> {
  return { ...designQuery(design), ...groundQuery(ground) };
}

export function readEarthworks(request: EarthworksRequest): Promise<Earthworks> {
  const { design } = request;
  const designAssetId = 'terrainId' in design ? design.terrainId : design.assetId;
  return readElementJson(designAssetId, 'earthworks', earthworksQuery(request));
}

export function hasDesign({ squareMetres, squareMetresWithoutGround }: EarthworksVolumes): boolean {
  return squareMetres + squareMetresWithoutGround > 0;
}
