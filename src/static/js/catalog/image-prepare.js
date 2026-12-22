export const DEFAULT_MAX_SIDE = 1600;
export const DEFAULT_QUALITY = 0.85;
// A file this small is not worth re-encoding.
export const DEFAULT_MIN_BYTES = 300 * 1024;

const EXTENSIONS = { 'image/webp': '.webp', 'image/jpeg': '.jpg' };

const toBlob = (canvas, type, quality) =>
  new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), type, quality);
    } catch {
      resolve(null);
    }
  });

/**
 * Shrinks a large photo in the browser before it is uploaded, so less has to travel each way.
 * Resolves with the file to upload: a downscaled and re-encoded copy, or the original `file`
 * when the copy would not help or anything goes wrong (no `createImageBitmap`, no canvas, an
 * undecodable image, an encoder that returns nothing, a result that is not smaller).
 *
 * - A file at or under `minBytes` is left alone.
 * - The longest side is brought down to `maxSide` and an image is never enlarged.
 * - The picture is decoded with its EXIF orientation applied (`imageOrientation: 'from-image'`),
 *   so the copy, which carries no EXIF, still displays the right way up.
 * - The copy is WebP at `quality`, or JPEG when the browser's encoder does not honor WebP;
 *   transparency is flattened onto white for JPEG.
 *
 * `deps` lets tests replace the browser: `createBitmap(file, options)`, `makeCanvas()`,
 * `makeFile(blob, name, type)`.
 */
export async function prepareImage(file, options = {}, deps = {}) {
  const {
    maxSide = DEFAULT_MAX_SIDE,
    quality = DEFAULT_QUALITY,
    minBytes = DEFAULT_MIN_BYTES,
    win = typeof window === 'undefined' ? undefined : window,
  } = options;
  try {
    if (!file || file.size <= minBytes) return file;
    const createBitmap =
      deps.createBitmap ?? (win?.createImageBitmap ? win.createImageBitmap.bind(win) : null);
    const makeCanvas = deps.makeCanvas ?? (() => win.document.createElement('canvas'));
    if (!createBitmap) return file;

    const bitmap = await createBitmap(file, { imageOrientation: 'from-image' });
    try {
      const longest = Math.max(bitmap.width, bitmap.height);
      if (!(longest > 0)) return file;
      const scale = Math.min(1, maxSide / longest);
      const canvas = makeCanvas();
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      if (!context) return file;

      let blob = await toBlob(draw(context, bitmap, canvas, false), 'image/webp', quality);
      let type = 'image/webp';
      if (!blob || blob.type !== 'image/webp') {
        // The encoder fell back to another format: use JPEG, which has no alpha, on white.
        type = 'image/jpeg';
        blob = await toBlob(draw(context, bitmap, canvas, true), type, quality);
      }
      if (!blob || blob.type !== type || !(blob.size > 0) || blob.size >= file.size) return file;

      const base = (file.name ?? 'image').replace(/\.[^.]+$/, '') || 'image';
      const name = `${base}${EXTENSIONS[type]}`;
      if (deps.makeFile) return deps.makeFile(blob, name, type);
      return typeof win?.File === 'function' ? new win.File([blob], name, { type }) : blob;
    } finally {
      bitmap.close?.();
    }
  } catch {
    return file;
  }
}

function draw(context, bitmap, canvas, flatten) {
  if (flatten) {
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
  } else {
    context.clearRect?.(0, 0, canvas.width, canvas.height);
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/**
 * The `prepare(file)` function a page script uses: `prepareImage` with the root's settings, or
 * the file untouched when the root says `data-downscale="off"`. `data-max-side` and
 * `data-downscale-min-bytes` override the defaults.
 */
export function preparerFor(root, win) {
  if (root.dataset.downscale === 'off') return async (file) => file;
  const maxSide = Number(root.dataset.maxSide) || DEFAULT_MAX_SIDE;
  const minBytes = Number(root.dataset.downscaleMinBytes) || DEFAULT_MIN_BYTES;
  return (file) => prepareImage(file, { maxSide, minBytes, win });
}
