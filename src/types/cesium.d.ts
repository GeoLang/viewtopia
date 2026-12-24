import type {
  Cesium3DTileFeature,
  Cesium3DTileset,
  HeadingPitchRange,
  VoxelPrimitive,
} from 'cesium';

declare module 'cesium' {
  // cesium 1.148 exports this class and leaves it out of its type declarations
  export class Cesium3DTileVectorFeature extends Cesium3DTileFeature {}

  // cesium 1.148 flies to a VoxelPrimitive and declares it only inside a promise
  interface Viewer {
    flyTo(
      target: Cesium3DTileset | VoxelPrimitive,
      options?: { offset?: HeadingPitchRange },
    ): Promise<boolean>;
  }
}
