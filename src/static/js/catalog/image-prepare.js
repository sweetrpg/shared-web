import { positiveNumber } from './upload-common.js';

export const DEFAULT_MAX_SIDE = 1600;
export const DEFAULT_QUALITY = 0.85;
// A file this small is not worth re-encoding.
export const DEFAULT_MIN_BYTES = 300 * 1024;
// An encoder that never answers must not hang the upload.
export const DEFAULT_ENCODE_TIMEOUT_MS = 10000;
const SNIFF_BYTES = 64 * 1024;

const EXTENSIONS = { 'image/webp': '.webp', 'image/jpeg': '.jpg', 'image/png': '.png' };

const toBlob = (canvas, type, quality, timeoutMs) =>
  new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), timeoutMs);
    try {
      canvas.toBlob(
        (blob) => {
          clearTimeout(timer);
          resolve(blob);
        },
        type,
        quality,
      );
    } catch {
      clearTimeout(timer);
      resolve(null);
    }
  });

const ascii = (bytes, at, text) => [...text].every((ch, i) => bytes[at + i] === ch.charCodeAt(0));

/**
 * True when `bytes` (the start of a file) show a moving picture that a canvas would flatten to a
 * still: a GIF, an animated WebP (the VP8X animation flag or an ANIM chunk) or an APNG (an
 * `acTL` chunk before the first `IDAT`). Judged by content, not the file's declared type.
 */
export function isAnimated(bytes) {
  if (ascii(bytes, 0, 'GIF8')) return true;
  if (ascii(bytes, 0, 'RIFF') && ascii(bytes, 8, 'WEBP')) {
    if (ascii(bytes, 12, 'VP8X') && (bytes[20] & 0x02) !== 0) return true;
    for (let i = 12; i + 4 <= bytes.length; i += 1) if (ascii(bytes, i, 'ANIM')) return true;
    return false;
  }
  if (bytes[0] === 0x89 && ascii(bytes, 1, 'PNG')) {
    let at = 8;
    while (at + 8 <= bytes.length) {
      const length =
        ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;
      if (ascii(bytes, at + 4, 'acTL')) return true;
      if (ascii(bytes, at + 4, 'IDAT')) return false;
      at += 12 + length;
    }
  }
  return false;
}

async function readHead(file) {
  const buffer = await file.slice(0, SNIFF_BYTES).arrayBuffer();
  return new Uint8Array(buffer);
}

/**
 * Shrinks a large photo in the browser before it is uploaded, so less has to travel each way.
 * Resolves with the file to upload: a downscaled and re-encoded copy, or the original `file`
 * when the copy would not help or anything goes wrong (no `createImageBitmap`, no canvas, an
 * undecodable image, an encoder that returns nothing or never answers, a result that is not
 * smaller).
 *
 * - A file at or under `minBytes` is left alone.
 * - A moving picture (GIF, animated WebP, APNG) is left alone: a canvas would keep one frame.
 * - The longest side is brought down to `maxSide` and an image is never enlarged.
 * - The picture is decoded with its EXIF orientation applied (`imageOrientation: 'from-image'`),
 *   so the copy, which carries no EXIF, still displays the right way up. A browser that does not
 *   read that option cannot be trusted with a JPEG, which is then left alone.
 * - The copy is WebP at `quality`. Where the browser's encoder does not write WebP, a JPEG source
 *   becomes JPEG, and a PNG or WebP source (which may have transparency) becomes PNG, never
 *   flattened onto a background.
 *
 * `deps` lets tests replace the browser: `createBitmap(file, options)`, `makeCanvas()`,
 * `makeFile(blob, name, type)`.
 */
export async function prepareImage(file, options = {}, deps = {}) {
  const win = options.win ?? (typeof window === 'undefined' ? undefined : window);
  const maxSide = positiveNumber(options.maxSide, DEFAULT_MAX_SIDE);
  const minBytes = positiveNumber(options.minBytes, DEFAULT_MIN_BYTES);
  const encodeTimeout = positiveNumber(options.encodeTimeoutMs, DEFAULT_ENCODE_TIMEOUT_MS);
  const quality = Math.min(1, positiveNumber(options.quality, DEFAULT_QUALITY));
  try {
    if (!file || file.size <= minBytes) return file;
    const createBitmap =
      deps.createBitmap ?? (win?.createImageBitmap ? win.createImageBitmap.bind(win) : null);
    const makeCanvas = deps.makeCanvas ?? (() => win.document.createElement('canvas'));
    if (!createBitmap) return file;
    if (isAnimated(await readHead(file))) return file;

    let orientationRead = false;
    const bitmap = await createBitmap(file, {
      get imageOrientation() {
        orientationRead = true;
        return 'from-image';
      },
    });
    try {
      if (!orientationRead && file.type === 'image/jpeg') return file;
      const longest = Math.max(bitmap.width, bitmap.height);
      if (!(longest > 0)) return file;
      const scale = Math.min(1, maxSide / longest);
      const canvas = makeCanvas();
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      if (!context) return file;

      let type = 'image/webp';
      let blob = await toBlob(draw(context, bitmap, canvas, false), type, quality, encodeTimeout);
      if (!blob || blob.type !== type) {
        // No WebP here. JPEG has no alpha, so only a JPEG source may go to JPEG (on white);
        // anything else may be transparent and stays PNG.
        const jpegSource = file.type === 'image/jpeg';
        type = jpegSource ? 'image/jpeg' : 'image/png';
        blob = await toBlob(draw(context, bitmap, canvas, jpegSource), type, quality, encodeTimeout);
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
 * `data-downscale-min-bytes` override the defaults; a value that is not a positive number is
 * ignored.
 */
export function preparerFor(root, win) {
  if (root.dataset.downscale === 'off') return async (file) => file;
  const maxSide = positiveNumber(root.dataset.maxSide, DEFAULT_MAX_SIDE);
  const minBytes = positiveNumber(root.dataset.downscaleMinBytes, DEFAULT_MIN_BYTES);
  return (file) => prepareImage(file, { maxSide, minBytes, win });
}
