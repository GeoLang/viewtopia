const OPAQUE_ALPHA = 128;

export function browserShowsWebglPictures(): boolean {
  const drawing = document.createElement('canvas');
  drawing.width = 1;
  drawing.height = 1;
  const gl = drawing.getContext('webgl2');
  if (!gl) return false;
  gl.clearColor(1, 1, 1, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  const copy = document.createElement('canvas');
  copy.width = 1;
  copy.height = 1;
  const context = copy.getContext('2d');
  if (!context) return false;
  // chromium with its Vulkan flag on can copy an empty picture though readPixels is right
  context.drawImage(drawing, 0, 0);
  const alpha = context.getImageData(0, 0, 1, 1).data[3];
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  // brave shifts the colours it returns by a step or two
  return alpha >= OPAQUE_ALPHA;
}
