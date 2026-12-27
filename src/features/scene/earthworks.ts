import { readElementJson } from '../elements/elementService';
import { valuesFilter, type GroupValues } from '../elements/quantities';

export type DesignSide = 'top' | 'bottom';

export interface EarthworksRequest {
  design: GroupValues;
  side: DesignSide;
  terrainId: string;
  alignmentId: number;
  intervalMetres: number;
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
  image: CutAndFillImage;
}

export function earthworksQuery({
  design,
  side,
  terrainId,
  alignmentId,
  intervalMetres,
}: EarthworksRequest): Record<string, string> {
  return {
    filter: JSON.stringify(valuesFilter(design.key, design.values)),
    side,
    terrain: terrainId,
    alignment: String(alignmentId),
    interval: String(intervalMetres),
  };
}

export function readEarthworks(assetId: string, request: EarthworksRequest): Promise<Earthworks> {
  return readElementJson(assetId, 'earthworks', earthworksQuery(request));
}

export function hasDesign({ squareMetres, squareMetresWithoutGround }: EarthworksVolumes): boolean {
  return squareMetres + squareMetresWithoutGround > 0;
}
