import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { initCoverUpload } from '../../src/static/js/catalog/cover-upload.js';
import { initSamplesUpload } from '../../src/static/js/catalog/samples-upload.js';
import { localPreview } from '../../src/static/js/catalog/upload-common.js';

const png = { type: 'image/png', size: 100 };
const flush = () => new Promise((r) => setTimeout(r, 0));
const ok = async () => ({ ok: true, status: 200 });

/** Gives the jsdom window the object URL API it lacks, recording what is created and freed. */
function withObjectURLs(window) {
  const log = { created: [], revoked: [] };
  window.URL.createObjectURL = () => {
    const url = `blob:test/${log.created.length + 1}`;
    log.created.push(url);
    return url;
  };
  window.URL.revokeObjectURL = (url) => log.revoked.push(url);
  return log;
}

function manualUploader() {
  const calls = [];
  return {
    calls,
    uploader: (url, body, onProgress) =>
      new Promise((resolve, reject) => calls.push({ url, resolve, reject, onProgress })),
  };
}

function coverSetup({ objectURLs = true, fetchFn = ok } = {}) {
  const dom = new JSDOM(`<div id="f" data-cover-upload data-assets-url="https://a.example"
    data-user-sub="auth0-abc" data-session-url="/s/cover" data-err-upload="Failed"
    data-err-network="Offline" data-err-record="Not saved" data-live-cover-path="asset/cover/live.png">
    <img data-cover="image" src="https://a.example/asset/cover/live.png">
    <input type="file" data-cover="input"><button type="button" data-cover="remove"></button>
    <p data-cover="error" hidden></p></div>`);
  const log = objectURLs ? withObjectURLs(dom.window) : null;
  const root = dom.window.document.getElementById('f');
  const { calls, uploader } = manualUploader();
  initCoverUpload(root, fetchFn, dom.window.document, uploader);
  const q = (hook) => root.querySelector(`[data-cover="${hook}"]`);
  const choose = (file) => {
    Object.defineProperty(q('input'), 'files', { value: [file], configurable: true });
    q('input').dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  };
  return { q, choose, calls, log, window: dom.window };
}

test('a chosen cover shows from the file at once, before the upload ends', async () => {
  const { q, choose, calls, log } = coverSetup();
  choose(png);
  await flush();
  assert.equal(q('image').getAttribute('src'), 'blob:test/1');
  assert.equal(calls.length, 1);
  assert.deepEqual(log.revoked, []);
});

test('after a successful upload the file stays on screen and is not downloaded again', async () => {
  const { q, choose, calls, log } = coverSetup();
  choose(png);
  await flush();
  calls[0].resolve({ ok: true, status: 200 });
  await flush();
  assert.equal(q('image').getAttribute('src'), 'blob:test/1');
  assert.equal(q('image').getAttribute('src').includes('cover-staged'), false);
  assert.deepEqual(log.revoked, []);
});

test('replacing the cover frees the earlier file URL once the new one is shown', async () => {
  const { q, choose, calls, log } = coverSetup();
  choose(png);
  await flush();
  calls[0].resolve({ ok: true, status: 200 });
  await flush();
  choose(png);
  await flush();
  calls[1].resolve({ ok: true, status: 200 });
  await flush();
  assert.equal(q('image').getAttribute('src'), 'blob:test/2');
  assert.deepEqual(log.revoked, ['blob:test/1']);
});

test('a refused upload puts the earlier image back and frees the file URL', async () => {
  const { q, choose, calls, log } = coverSetup();
  choose(png);
  await flush();
  calls[0].resolve({ ok: false, status: 500 });
  await flush();
  assert.equal(q('image').getAttribute('src'), 'https://a.example/asset/cover/live.png');
  assert.deepEqual(log.revoked, ['blob:test/1']);
});

test('a network error and a refused session record both restore the image', async () => {
  const first = coverSetup();
  first.choose(png);
  await flush();
  first.calls[0].reject(new Error('offline'));
  await flush();
  assert.equal(first.q('image').getAttribute('src'), 'https://a.example/asset/cover/live.png');
  assert.deepEqual(first.log.revoked, ['blob:test/1']);

  const second = coverSetup({ fetchFn: async () => ({ ok: false, status: 500 }) });
  second.choose(png);
  await flush();
  second.calls[0].resolve({ ok: true, status: 200 });
  await flush();
  assert.equal(second.q('image').getAttribute('src'), 'https://a.example/asset/cover/live.png');
  assert.deepEqual(second.log.revoked, ['blob:test/1']);
});

test('removing the staged cover frees the file URL and brings the live cover back', async () => {
  const { q, choose, calls, log, window } = coverSetup();
  choose(png);
  await flush();
  calls[0].resolve({ ok: true, status: 200 });
  await flush();
  q('remove').dispatchEvent(new window.MouseEvent('click'));
  await flush();
  assert.match(q('image').getAttribute('src'), /^https:\/\/a\.example\/asset\/cover\/live\.png\?t=\d+$/);
  assert.deepEqual(log.revoked, ['blob:test/1']);
});

test('removing with no live cover and no placeholder leaves no revoked blob behind', async () => {
  const dom = new JSDOM(`<div id="f" data-cover-upload data-assets-url="https://a.example"
    data-user-sub="auth0-abc" data-session-url="/s/cover">
    <img data-cover="image"><input type="file" data-cover="input">
    <button type="button" data-cover="remove"></button><p data-cover="error" hidden></p></div>`);
  const log = withObjectURLs(dom.window);
  const root = dom.window.document.getElementById('f');
  const { calls, uploader } = manualUploader();
  initCoverUpload(root, ok, dom.window.document, uploader);
  const input = root.querySelector('[data-cover="input"]');
  Object.defineProperty(input, 'files', { value: [png], configurable: true });
  input.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  await flush();
  calls[0].resolve({ ok: true, status: 200 });
  await flush();
  root.querySelector('[data-cover="remove"]').dispatchEvent(new dom.window.MouseEvent('click'));
  await flush();
  assert.equal(root.querySelector('[data-cover="image"]').hasAttribute('src'), false);
  assert.deepEqual(log.revoked, ['blob:test/1']);
});

test('without object URL support the cover still loads from the server as before', async () => {
  const { q, choose, calls } = coverSetup({ objectURLs: false });
  choose(png);
  await flush();
  assert.equal(q('image').getAttribute('src'), 'https://a.example/asset/cover/live.png');
  calls[0].resolve({ ok: true, status: 200 });
  await flush();
  assert.match(q('image').getAttribute('src'), /\/asset\/cover-staged\/auth0-abc-\d+\?t=\d+$/);
});

function samplesSetup({ fetchFn = ok } = {}) {
  const dom = new JSDOM(`<div id="f" data-samples-upload data-assets-url="https://a.example"
    data-user-sub="auth0-abc" data-session-url="/s/samples" data-max-samples="5"
    data-err-upload="Failed" data-err-network="Offline" data-err-save="Not saved"
    data-text-alt="Sample" data-label-remove-prefix="Remove">
    <div data-samples="list"></div><label data-samples="trigger"></label>
    <input type="file" data-samples="input"><p data-samples="error" hidden></p>
    <template data-sample-chip-template><span class="chip"><img class="chip-thumbnail"><button type="button" class="chip-remove"></button></span></template>
  </div>`);
  const log = withObjectURLs(dom.window);
  const root = dom.window.document.getElementById('f');
  const { calls, uploader } = manualUploader();
  initSamplesUpload(root, fetchFn, dom.window.document, uploader);
  const q = (hook) => root.querySelector(`[data-samples="${hook}"]`);
  const choose = (file) => {
    Object.defineProperty(q('input'), 'files', { value: [file], configurable: true });
    q('input').dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  };
  return { root, q, choose, calls, log, window: dom.window };
}

test('a sample thumbnail comes from the chosen file and is freed when the chip is removed', async () => {
  const { root, choose, calls, log, window } = samplesSetup();
  choose(png);
  await flush();
  calls[0].resolve({ ok: true, status: 200 });
  await flush();
  assert.equal(root.querySelector('.chip-thumbnail').getAttribute('src'), 'blob:test/1');
  assert.deepEqual(log.revoked, []);
  root.querySelector('.chip-remove').dispatchEvent(new window.MouseEvent('click'));
  await flush();
  assert.deepEqual(log.revoked, ['blob:test/1']);
});

test('a failed sample upload or a refused list frees the file URL', async () => {
  const failed = samplesSetup();
  failed.choose(png);
  await flush();
  failed.calls[0].resolve({ ok: false, status: 500 });
  await flush();
  assert.deepEqual(failed.log.revoked, ['blob:test/1']);

  const refused = samplesSetup({ fetchFn: async () => ({ ok: false, status: 500 }) });
  refused.choose(png);
  await flush();
  refused.calls[0].resolve({ ok: true, status: 200 });
  await flush();
  assert.equal(refused.root.querySelectorAll('.chip').length, 0);
  assert.deepEqual(refused.log.revoked, ['blob:test/1']);
});

test('localPreview returns null and frees nothing when the browser has no object URLs', () => {
  const none = localPreview({ URL: {} });
  assert.equal(none.create(png), null);
  none.revoke('blob:x');
  assert.equal(localPreview(undefined).create(png), null);
  const throwing = localPreview({
    URL: { createObjectURL: () => { throw new Error('no'); }, revokeObjectURL: () => {} },
  });
  assert.equal(throwing.create(png), null);
});
