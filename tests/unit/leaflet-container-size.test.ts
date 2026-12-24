import { it, expect } from 'vitest';
import L from 'leaflet';
import { fitLeafletToContainer } from '../../src/hooks/useLeaflet';

const ICELAND: L.LatLngTuple = [64.14, -21.9];

function setSize(container: HTMLElement, width: number, height: number) {
  Object.defineProperty(container, 'clientWidth', { value: width, configurable: true });
  Object.defineProperty(container, 'clientHeight', { value: height, configurable: true });
}

it('keeps the exact centre when the container has the same size', () => {
  const container = document.createElement('div');
  setSize(container, 638, 307);
  const map = L.map(container, { center: ICELAND, zoom: 6 });

  fitLeafletToContainer(map);

  expect(map.getCenter()).toEqual(L.latLng(ICELAND));
});

it('takes the new size when the container was resized', () => {
  const container = document.createElement('div');
  setSize(container, 638, 307);
  const map = L.map(container, { center: ICELAND, zoom: 6 });

  setSize(container, 1276, 614);
  fitLeafletToContainer(map);

  expect(map.getSize()).toEqual(L.point(1276, 614));
});
