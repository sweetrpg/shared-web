import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import {
  isAnimated,
  prepareImage,
  preparerFor,
} from '../../src/static/js/catalog/image-prepare.js';
import { initCoverUpload } from '../../src/static/js/catalog/cover-upload.js';
import { initSamplesUpload } from '../../src/static/js/catalog/samples-upload.js';

const MB = 1024 * 1024;
const JPEG_HEAD = [0xff, 0xd8, 0xff, 0xe0, 0, 0x10];
const withBytes = (bytes, fields) => ({
  ...fields,
  slice: () => ({ arrayBuffer: async () => Uint8Array.from(bytes).buffer }),
});
const photo = (size = 3 * MB, name = 'IMG_0001.JPG') =>
  withBytes(JPEG_HEAD, { type: 'image/jpeg', size, name });
const text = (value) => [...value].map((ch) => ch.charCodeAt(0));
const pngHead = (...chunks) => [
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ...chunks.flatMap((name) => [0, 0, 0, 0, ...text(name), 0, 0, 0, 0]),
];
const png = (size = 3 * MB, bytes = pngHead('IHDR', 'IDAT')) =>
  withBytes(bytes, { type: 'image/png', size, name: 'shot.png' });

/** A fake browser: records what the canvas was asked to do and what the encoder was given. */
function fakeBrowser({
  width = 4000,
  height = 3000,
  encoded = { webp: 400 * 1024, jpeg: 500 * 1024, png: 600 * 1024 },
  readsOrientation = true,
  neverEncodes = false,
} = {}) {
  const calls = { bitmapOptions: [], draws: [], fills: 0, encodes: [], closed: 0, canvas: null };
  const context = {
    fillStyle: '',
    fillRect: () => (calls.fills += 1),
    clearRect: () => {},
    drawImage: (bitmap, x, y, w, h) => calls.draws.push([w, h]),
  };
  const deps = {
    createBitmap: async (file, options) => {
      if (readsOrientation) calls.bitmapOptions.push({ imageOrientation: options.imageOrientation });
      return { width, height, close: () => (calls.closed += 1) };
    },
    makeCanvas: () => {
      const canvas = {
        width: 0,
        height: 0,
        getContext: () => context,
        toBlob: (callback, type, quality) => {
          calls.encodes.push([type, quality]);
          if (neverEncodes) return;
          const kind = type === 'image/webp' ? 'webp' : type === 'image/png' ? 'png' : 'jpeg';
          callback(encoded[kind] == null ? null : { type: encoded.type?.[kind] ?? type, size: encoded[kind] });
        },
      };
      calls.canvas = canvas;
      return canvas;
    },
    makeFile: (blob, name, type) => ({ ...blob, name, type, isFile: true }),
  };
  return { calls, deps, context };
}

test('a small file is left alone without decoding it', async () => {
  const { deps, calls } = fakeBrowser();
  const file = photo(200 * 1024);
  assert.equal(await prepareImage(file, {}, deps), file);
  assert.deepEqual(calls.bitmapOptions, []);
});

test('a large photo is scaled to the longest side, re-encoded as WebP at 85%, and renamed', async () => {
  const { deps, calls } = fakeBrowser();
  const out = await prepareImage(photo(), {}, deps);
  assert.equal(calls.canvas.width, 1600);
  assert.equal(calls.canvas.height, 1200);
  assert.deepEqual(calls.draws, [[1600, 1200]]);
  assert.deepEqual(calls.encodes, [['image/webp', 0.85]]);
  assert.equal(out.type, 'image/webp');
  assert.equal(out.name, 'IMG_0001.webp');
  assert.equal(out.size, 400 * 1024);
  assert.equal(calls.closed, 1);
});

test('the picture is decoded with its EXIF orientation applied', async () => {
  const { deps, calls } = fakeBrowser();
  await prepareImage(photo(), {}, deps);
  assert.deepEqual(calls.bitmapOptions, [{ imageOrientation: 'from-image' }]);
});

test('an image is never enlarged', async () => {
  const { deps, calls } = fakeBrowser({ width: 800, height: 600 });
  const out = await prepareImage(photo(2 * MB), {}, deps);
  assert.equal(calls.canvas.width, 800);
  assert.equal(calls.canvas.height, 600);
  assert.equal(out.isFile, true);
});

test('a portrait image is limited on its height', async () => {
  const { deps, calls } = fakeBrowser({ width: 3000, height: 4000 });
  await prepareImage(photo(), {}, deps);
  assert.equal(calls.canvas.width, 1200);
  assert.equal(calls.canvas.height, 1600);
});

test('maxSide, quality and minBytes come from the options', async () => {
  const { deps, calls } = fakeBrowser();
  await prepareImage(photo(), { maxSide: 1000, quality: 0.6 }, deps);
  assert.equal(calls.canvas.width, 1000);
  assert.deepEqual(calls.encodes[0], ['image/webp', 0.6]);
  const small = fakeBrowser();
  const file = photo(2 * MB);
  assert.equal(await prepareImage(file, { minBytes: 5 * MB }, small.deps), file);
});

test('when the encoder cannot write WebP the copy is JPEG on a white background', async () => {
  const { deps, calls } = fakeBrowser({ encoded: { webp: 900 * 1024, jpeg: 500 * 1024, type: { webp: 'image/png' } } });
  const out = await prepareImage(photo(), {}, deps);
  assert.deepEqual(
    calls.encodes.map(([type]) => type),
    ['image/webp', 'image/jpeg'],
  );
  assert.equal(calls.fills, 1);
  assert.equal(out.type, 'image/jpeg');
  assert.equal(out.name, 'IMG_0001.jpg');
});

test('the original is returned whenever the copy cannot be made or is not smaller', async () => {
  const file = photo();
  const noBitmap = fakeBrowser();
  noBitmap.deps.createBitmap = null;
  assert.equal(await prepareImage(file, { win: {} }, noBitmap.deps), file);

  const throwing = fakeBrowser();
  throwing.deps.createBitmap = async () => {
    throw new Error('cannot decode');
  };
  assert.equal(await prepareImage(file, {}, throwing.deps), file);

  const noContext = fakeBrowser();
  const makeCanvas = noContext.deps.makeCanvas;
  noContext.deps.makeCanvas = () => ({ ...makeCanvas(), getContext: () => null });
  assert.equal(await prepareImage(file, {}, noContext.deps), file);

  const noEncoder = fakeBrowser({ encoded: { webp: null, jpeg: null } });
  assert.equal(await prepareImage(file, {}, noEncoder.deps), file);

  const bigger = fakeBrowser({ width: 800, height: 600, encoded: { webp: 5 * MB, jpeg: 5 * MB } });
  assert.equal(await prepareImage(file, {}, bigger.deps), file);
});

test('preparerFor reads the root settings and can switch downscaling off', async () => {
  const dom = new JSDOM('<div id="a" data-max-side="900" data-downscale-min-bytes="1"></div><div id="b" data-downscale="off"></div>');
  const a = dom.window.document.getElementById('a');
  const b = dom.window.document.getElementById('b');
  const off = preparerFor(b, dom.window);
  const file = photo();
  assert.equal(await off(file), file);
  assert.equal(typeof preparerFor(a, dom.window), 'function');
});

const flush = () => new Promise((r) => setTimeout(r, 0));
const ok = async () => ({ ok: true, status: 200 });

test('the cover uploads the prepared copy, and the size limit applies to it', async () => {
  const dom = new JSDOM(`<div id="f" data-cover-upload data-assets-url="https://a.example"
    data-user-sub="auth0-abc" data-session-url="/s/cover" data-max-bytes="1048576" data-err-size="Too big">
    <img data-cover="image" src="x"><input type="file" data-cover="input">
    <button type="button" data-cover="remove"></button><p data-cover="error" hidden></p></div>`);
  const root = dom.window.document.getElementById('f');
  const uploaded = [];
  const small = { type: 'image/webp', size: 400 * 1024, name: 'c.webp' };
  initCoverUpload(
    root,
    ok,
    dom.window.document,
    async (url, body) => {
      uploaded.push(body.get('file'));
      return { ok: true, status: 200 };
    },
    async () => small,
  );
  const input = root.querySelector('[data-cover="input"]');
  const choose = (file) => {
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  };
  choose({ type: 'image/jpeg', size: 8 * MB, name: 'big.jpg' });
  await flush();
  assert.equal(uploaded.length, 1, 'an 8 MB original passes because its copy fits');
  assert.equal(root.querySelector('[data-cover="error"]').hidden, true);

});

test('a copy that is still over the limit is refused without uploading', async () => {
  const dom = new JSDOM(`<div id="f" data-cover-upload data-assets-url="https://a.example"
    data-user-sub="auth0-abc" data-session-url="/s/cover" data-max-bytes="1048576" data-err-size="Too big">
    <img data-cover="image" src="x"><input type="file" data-cover="input">
    <button type="button" data-cover="remove"></button><p data-cover="error" hidden></p></div>`);
  const root = dom.window.document.getElementById('f');
  let calls = 0;
  initCoverUpload(
    root,
    ok,
    dom.window.document,
    async () => {
      calls += 1;
      return { ok: true, status: 200 };
    },
    async () => ({ type: 'image/jpeg', size: 2 * MB, name: 'still-big.jpg' }),
  );
  const input = root.querySelector('[data-cover="input"]');
  Object.defineProperty(input, 'files', { value: [{ type: 'image/jpeg', size: 9 * MB, name: 'x.jpg' }], configurable: true });
  input.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  await flush();
  assert.equal(calls, 0);
  const error = root.querySelector('[data-cover="error"]');
  assert.equal(error.hidden, false);
  assert.equal(error.textContent, 'Too big');
  assert.equal(root.querySelector('[data-cover="image"]').getAttribute('src'), 'x');
});

test('a sample uploads the prepared copy and a copy over the limit is refused', async () => {
  const make = () => {
    const dom = new JSDOM(`<div id="f" data-samples-upload data-assets-url="https://a.example"
      data-user-sub="auth0-abc" data-session-url="/s/samples" data-max-bytes="1048576"
      data-err-size="Too big" data-text-alt="Sample" data-label-remove-prefix="Remove">
      <div data-samples="list"></div><label data-samples="trigger"></label>
      <input type="file" data-samples="input"><p data-samples="error" hidden></p>
      <template data-sample-chip-template><span class="chip"><img class="chip-thumbnail"><button type="button" class="chip-remove"></button></span></template></div>`);
    const root = dom.window.document.getElementById('f');
    const input = root.querySelector('[data-samples="input"]');
    const choose = (file) => {
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      input.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    };
    return { dom, root, choose };
  };

  const good = make();
  const sent = [];
  initSamplesUpload(
    good.root,
    ok,
    good.dom.window.document,
    async (url, body) => {
      sent.push(body.get('file'));
      return { ok: true, status: 200 };
    },
    async () => ({ type: 'image/webp', size: 300 * 1024, name: 's.webp' }),
  );
  good.choose({ type: 'image/jpeg', size: 6 * MB, name: 's.jpg' });
  await flush();
  assert.equal(sent.length, 1);
  assert.equal(good.root.querySelectorAll('.chip').length, 1);

  const bad = make();
  let uploads = 0;
  initSamplesUpload(
    bad.root,
    ok,
    bad.dom.window.document,
    async () => {
      uploads += 1;
      return { ok: true, status: 200 };
    },
    async () => ({ type: 'image/jpeg', size: 3 * MB, name: 's.jpg' }),
  );
  bad.choose({ type: 'image/jpeg', size: 9 * MB, name: 's.jpg' });
  await flush();
  assert.equal(uploads, 0);
  assert.equal(bad.root.querySelector('[data-samples="error"]').textContent, 'Too big');
  assert.equal(bad.root.querySelectorAll('.chip').length, 0);
});

const noWebP = { webp: 900 * 1024, jpeg: 500 * 1024, png: 700 * 1024, type: { webp: 'image/png' } };

test('a transparent PNG is never flattened when WebP is not written: it stays PNG or is left alone', async () => {
  const smaller = fakeBrowser({ encoded: noWebP });
  const out = await prepareImage(png(), {}, smaller.deps);
  assert.deepEqual(
    smaller.calls.encodes.map(([type]) => type),
    ['image/webp', 'image/png'],
  );
  assert.equal(smaller.calls.fills, 0, 'no white background was painted');
  assert.equal(out.type, 'image/png');
  assert.equal(out.name, 'shot.png');

  const notSmaller = fakeBrowser({ encoded: { ...noWebP, png: 5 * MB } });
  const original = png();
  assert.equal(await prepareImage(original, {}, notSmaller.deps), original);
  assert.equal(notSmaller.calls.fills, 0);
});

test('a WebP source without WebP encoding is treated as possibly transparent too', async () => {
  const { deps, calls } = fakeBrowser({ encoded: noWebP });
  const source = withBytes(text('RIFF....WEBPVP8 '), { type: 'image/webp', size: 3 * MB, name: 'a.webp' });
  const out = await prepareImage(source, {}, deps);
  assert.equal(calls.fills, 0);
  assert.equal(out.type, 'image/png');
});

test('isAnimated recognizes GIF, animated WebP, and APNG, and passes still images', () => {
  assert.equal(isAnimated(Uint8Array.from(text('GIF89a'))), true);
  const webp = (flags, extra = []) =>
    Uint8Array.from([...text('RIFF'), 0, 0, 0, 0, ...text('WEBP'), ...text('VP8X'), 10, 0, 0, 0, flags, 0, 0, 0, ...extra]);
  assert.equal(isAnimated(webp(0x02)), true);
  assert.equal(isAnimated(webp(0x00)), false);
  assert.equal(isAnimated(webp(0x00, text('ANIM'))), true);
  assert.equal(isAnimated(Uint8Array.from(pngHead('IHDR', 'acTL', 'IDAT'))), true);
  assert.equal(isAnimated(Uint8Array.from(pngHead('IHDR', 'IDAT'))), false);
  assert.equal(isAnimated(Uint8Array.from(JPEG_HEAD)), false);
});

test('a moving picture is left alone, whatever type it claims', async () => {
  const cases = [
    withBytes(text('GIF89a'), { type: 'image/png', size: 3 * MB, name: 'renamed.png' }),
    png(3 * MB, pngHead('IHDR', 'acTL', 'IDAT')),
  ];
  for (const file of cases) {
    const { deps, calls } = fakeBrowser();
    assert.equal(await prepareImage(file, {}, deps), file);
    assert.deepEqual(calls.bitmapOptions, [], 'it was not even decoded');
  }
});

test('an unreadable head means the original is uploaded', async () => {
  const { deps } = fakeBrowser();
  const file = { type: 'image/jpeg', size: 3 * MB, name: 'x.jpg' };
  assert.equal(await prepareImage(file, {}, deps), file);
});

test('a browser that ignores the EXIF orientation option gets its JPEGs left alone, other types processed', async () => {
  const ignoring = fakeBrowser({ readsOrientation: false });
  const jpeg = photo();
  assert.equal(await prepareImage(jpeg, {}, ignoring.deps), jpeg);
  assert.equal(ignoring.calls.closed, 1, 'the decoded bitmap was still released');
  const other = fakeBrowser({ readsOrientation: false });
  const out = await prepareImage(png(), {}, other.deps);
  assert.equal(out.type, 'image/webp');
});

test('a setting that is not a positive number falls back to the default', async () => {
  const { deps, calls } = fakeBrowser();
  await prepareImage(photo(), { maxSide: -5, quality: 'abc', minBytes: 0 }, deps);
  assert.equal(calls.canvas.width, 1600);
  assert.equal(calls.encodes[0][1], 0.85);
  const dom = new JSDOM('<div id="a" data-max-side="-5" data-downscale-min-bytes="abc"></div>');
  const small = photo(200 * 1024);
  const prepare = preparerFor(dom.window.document.getElementById('a'), dom.window);
  assert.equal(await prepare(small), small, 'a bad min-bytes means the default, not 0');
});

test('an encoder that never answers cannot hang the upload', async () => {
  const { deps } = fakeBrowser({ neverEncodes: true });
  const file = photo();
  const started = Date.now();
  assert.equal(await prepareImage(file, { encodeTimeoutMs: 50 }, deps), file);
  assert.ok(Date.now() - started < 2000);
});
