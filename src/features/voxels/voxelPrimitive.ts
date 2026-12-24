import {
  Cartographic,
  Cesium3DTilesVoxelProvider,
  CustomShader,
  OrientedBoundingBox,
  VoxelPrimitive,
  VoxelShapeType,
  type VoxelCell,
} from 'cesium';
import { toRow, type FeatureProp } from '../../store/featurePicker';
import { formatVoxelValue, fullRangeStyle, requireRange, voxelShaderText, type VoxelStyle } from './voxelStyle';

const VOXEL_EXTENSION = '3DTILES_content_voxels';

// tiletopia writes NC_FILL_FLOAT, 9.969e36, where a cell has no value
const LEAST_MISSING_VALUE = 9e36;

export function isVoxelTileset(tilesetJson: object): boolean {
  const { extensionsUsed } = tilesetJson as { extensionsUsed?: string[] };
  return extensionsUsed?.includes(VOXEL_EXTENSION) ?? false;
}

export function applyVoxelStyle(primitive: VoxelPrimitive, style?: VoxelStyle): void {
  const { provider } = primitive;
  primitive.customShader = new CustomShader({
    fragmentShaderText: voxelShaderText(style ?? fullRangeStyle(provider), provider),
  });
}

function reachesBelowGround(primitive: VoxelPrimitive): boolean {
  if (primitive.shape === VoxelShapeType.ELLIPSOID) return primitive.minBounds.z < 0;
  return OrientedBoundingBox.computeCorners(primitive.orientedBoundingBox).some(
    (corner) => Cartographic.fromCartesian(corner).height < 0,
  );
}

export async function loadVoxelPrimitive(url: string): Promise<VoxelPrimitive> {
  const provider = await Cesium3DTilesVoxelProvider.fromUrl(url);
  for (const variable of provider.names) requireRange(provider, variable);
  const primitive = new VoxelPrimitive({ provider });
  // cesium's linear sampling mixes missing values into their neighbours and shows the seams between tiles
  primitive.nearestSampling = true;
  // cesium hides voxels behind the globe while depthTest is on
  primitive.depthTest = !reachesBelowGround(primitive);
  return primitive;
}

export function voxelCellRows(cell: VoxelCell): FeatureProp[] {
  return cell.getNames().map((name) => {
    // cesium answers a one element array for a scalar
    const [value] = cell.getProperty(name) as ArrayLike<number> & Iterable<number>;
    return toRow(name, value >= LEAST_MISSING_VALUE ? 'No value' : formatVoxelValue(value));
  });
}
