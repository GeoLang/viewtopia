import { drawAttributions } from '../features/attribution/attributions';

const HTML2CANVAS_SKIPPED_CLASSES = [
  'leaflet-tile-pane',
  'leaflet-ordered-layers-pane',
  'leaflet-overlay-pane',
  'leaflet-control-container',
];

async function svgImage(svg: SVGSVGElement): Promise<HTMLImageElement> {
  const standalone = svg.cloneNode(true) as SVGSVGElement;
  // browsers apply the root element's css transform inside an svg image too, which moves the drawing twice
  standalone.removeAttribute('style');
  const image = new Image();
  const markup = new XMLSerializer().serializeToString(standalone);
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
  await image.decode();
  return image;
}

async function drawTilesAndOverlays(
  context: CanvasRenderingContext2D,
  container: HTMLElement,
  outputPixelsPerCssPixel: number,
): Promise<void> {
  const { left, top } = container.getBoundingClientRect();
  const outputX = (x: number) => Math.round((x - left) * outputPixelsPerCssPixel);
  const outputY = (y: number) => Math.round((y - top) * outputPixelsPerCssPixel);
  const draw = (image: HTMLImageElement, box: DOMRect) => {
    const x = outputX(box.left);
    const y = outputY(box.top);
    context.drawImage(image, x, y, outputX(box.right) - x, outputY(box.bottom) - y);
  };

  for (const tile of container.querySelectorAll<HTMLImageElement>('img.leaflet-tile-loaded')) {
    draw(tile, tile.getBoundingClientRect());
  }
  const orderedPanes = [...container.querySelectorAll<HTMLElement>('.leaflet-ordered-layers-pane > .leaflet-pane')].sort(
    (left, right) => Number(left.style.zIndex) - Number(right.style.zIndex),
  );
  const overlayPanes = [...orderedPanes, ...container.querySelectorAll('.leaflet-overlay-pane')];
  const overlays = overlayPanes.flatMap((pane) => [
    ...pane.querySelectorAll<HTMLImageElement | SVGSVGElement>(':scope > img, :scope > svg'),
  ]);
  for (const overlay of overlays) {
    context.globalAlpha = Number(getComputedStyle(overlay).opacity);
    const image = overlay instanceof SVGSVGElement ? await svgImage(overlay) : overlay;
    draw(image, overlay.getBoundingClientRect());
  }
  context.globalAlpha = 1;
}

export async function leafletMapImage(
  container: HTMLElement,
  attributions: string[],
): Promise<HTMLCanvasElement> {
  const { default: html2canvas } = await import('html2canvas');
  const outputPixelsPerCssPixel = window.devicePixelRatio;
  // html2canvas fetches images again, and CachedTileLayer has revoked the tile urls by then
  const markers = await html2canvas(container, {
    backgroundColor: null,
    logging: false,
    scale: outputPixelsPerCssPixel,
    onclone: (_document, clonedContainer) => {
      clonedContainer.style.background = 'transparent';
    },
    ignoreElements: (element) =>
      HTML2CANVAS_SKIPPED_CLASSES.some((name) => element.classList.contains(name)),
  });
  const image = document.createElement('canvas');
  image.width = markers.width;
  image.height = markers.height;
  const context = image.getContext('2d');
  if (!context) throw new Error('the browser gave no 2D context');
  context.fillStyle = getComputedStyle(container).backgroundColor;
  context.fillRect(0, 0, image.width, image.height);
  await drawTilesAndOverlays(context, container, outputPixelsPerCssPixel);
  context.drawImage(markers, 0, 0);
  drawAttributions(context, attributions, {
    width: image.width,
    height: image.height,
    outputPixelsPerCssPixel,
  });
  return image;
}
