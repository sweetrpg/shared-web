import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { initCoverUpload } from '../../src/static/js/catalog/cover-upload.js';
import { initSamplesUpload } from '../../src/static/js/catalog/samples-upload.js';
import {
  DEFAULT_UPLOAD_TIMEOUT_MS,
  uploadIndicator,
  uploadTimeoutFor,
  xhrUploader,
} from '../../src/static/js/catalog/upload-common.js';

const png = { type: 'image/png', size: 100 };
const flush = () => new Promise((r) => setTimeout(r, 0));
const texts = `data-text-uploading="Uploading cover..." data-text-saving="Saving..."
  data-text-uploaded="Cover uploaded"`;

/** A controllable uploader: each call parks until the test settles it. */
function manualUploader() {
  const calls = [];
  const uploader = (url, body, onProgress) =>
    new Promise((resolve, reject) => calls.push({ url, onProgress, resolve, reject }));
  return { calls, uploader };
}
const sessionOk = async () => ({ ok: true, status: 200 });

function coverSetup({ withIndicator = true, fetchFn = sessionOk } = {}) {
  const dom = new JSDOM(`<div id="f" data-cover-upload data-assets-url="https://a.example"
    data-user-sub="auth0-abc" data-session-url="/s/cover" data-err-upload="Failed" ${texts}
    data-err-network="Offline" data-err-record="Not saved">
    <img data-cover="image" src="x"><input type="file" data-cover="input">
    <button type="button" data-cover="remove"></button><p data-cover="error" hidden></p>
    ${withIndicator ? '<p data-cover="status" aria-live="polite"></p><progress data-cover="progress" hidden></progress>' : ''}
  </div>`);
  const root = dom.window.document.getElementById('f');
  const { calls, uploader } = manualUploader();
  initCoverUpload(root, fetchFn, dom.window.document, uploader);
  const q = (hook) => root.querySelector(`[data-cover="${hook}"]`);
  const choose = (file) => {
    Object.defineProperty(q('input'), 'files', { value: [file], configurable: true });
    q('input').dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  };
  return { root, q, choose, calls };
}

test('choosing a cover shows the uploading state, a progress bar, and disables the controls', async () => {
  const { root, q, choose, calls } = coverSetup();
  choose(png);
  await flush();
  assert.equal(root.dataset.uploadState, 'uploading');
  assert.equal(q('progress').getAttribute('aria-busy'), 'true');
  assert.equal(root.hasAttribute('aria-busy'), false);
  assert.equal(q('status').textContent, 'Uploading cover...');
  assert.equal(q('progress').hidden, false);
  assert.equal(q('input').disabled, true);
  assert.equal(q('remove').disabled, true);
  assert.equal(calls.length, 1);
});

test('the bar is indeterminate until progress arrives, then follows it', async () => {
  const { q, choose, calls } = coverSetup();
  choose(png);
  await flush();
  assert.equal(q('progress').hasAttribute('value'), false);
  calls[0].onProgress(0.4);
  assert.equal(q('progress').value, 0.4);
  assert.equal(q('progress').max, 1);
  calls[0].onProgress(1.7);
  assert.equal(q('progress').value, 1);
});

test('after the upload the status says saving, then done, and the controls come back', async () => {
  let release;
  const slowSession = () => new Promise((resolve) => (release = () => resolve({ ok: true, status: 200 })));
  const { root, q, choose, calls } = coverSetup({ fetchFn: slowSession });
  choose(png);
  await flush();
  calls[0].resolve({ ok: true, status: 200 });
  await flush();
  assert.equal(q('status').textContent, 'Saving...');
  assert.equal(q('input').disabled, true);
  release();
  await flush();
  assert.equal(q('status').textContent, 'Cover uploaded');
  assert.equal(q('progress').hidden, true);
  assert.equal(q('input').disabled, false);
  assert.equal(q('remove').disabled, false);
  assert.equal(root.dataset.uploadState, undefined);
  assert.equal(q('progress').getAttribute('aria-busy'), 'false');
});

test('a refused upload clears the state, shows the error, and re-enables the controls', async () => {
  const { root, q, choose, calls } = coverSetup();
  choose(png);
  await flush();
  calls[0].resolve({ ok: false, status: 500 });
  await flush();
  assert.equal(q('status').textContent, '');
  assert.equal(q('progress').hidden, true);
  assert.equal(q('input').disabled, false);
  assert.equal(q('remove').disabled, false);
  assert.equal(q('error').hidden, false);
  assert.equal(root.dataset.uploadState, undefined);
});

test('a network error clears the state and re-enables the controls', async () => {
  const { q, choose, calls } = coverSetup();
  choose(png);
  await flush();
  calls[0].reject(new Error('offline'));
  await flush();
  assert.equal(q('status').textContent, '');
  assert.equal(q('input').disabled, false);
  assert.equal(q('error').textContent, 'Offline');
});

test('a session that refuses the name clears the state without a done message', async () => {
  const { q, choose, calls } = coverSetup({ fetchFn: async () => ({ ok: false, status: 500 }) });
  choose(png);
  await flush();
  calls[0].resolve({ ok: true, status: 200 });
  await flush();
  assert.equal(q('status').textContent, '');
  assert.equal(q('input').disabled, false);
  assert.equal(q('error').textContent, 'Not saved');
});

test('a file refused before upload never shows the uploading state', async () => {
  const { root, q, choose, calls } = coverSetup();
  choose({ type: 'text/plain', size: 1 });
  await flush();
  assert.equal(calls.length, 0);
  assert.equal(root.dataset.uploadState, undefined);
  assert.equal(q('status').textContent, '');
});

test('without the status and progress hooks the upload still works and the controls still lock', async () => {
  const { root, q, choose, calls } = coverSetup({ withIndicator: false });
  choose(png);
  await flush();
  assert.equal(root.dataset.uploadState, 'uploading');
  assert.equal(q('input').disabled, true);
  calls[0].resolve({ ok: true, status: 200 });
  await flush();
  assert.equal(q('input').disabled, false);
  assert.equal(root.dataset.saveState, 'saved');
});

function samplesSetup() {
  const dom = new JSDOM(`<div id="f" data-samples-upload data-assets-url="https://a.example"
    data-user-sub="auth0-abc" data-session-url="/s/samples" data-max-samples="5"
    data-text-uploading="Uploading sample..." data-text-saving="Saving..."
    data-text-uploaded="Sample uploaded" data-err-upload="Failed" data-err-network="Offline"
    data-err-save="Not saved" data-text-alt="Sample" data-label-remove-prefix="Remove">
    <div data-samples="list"><span class="chip" data-id="auth0-abc-1"><img class="chip-thumbnail"><button type="button" class="chip-remove"></button></span></div>
    <label data-samples="trigger"></label><input type="file" data-samples="input">
    <p data-samples="error" hidden></p>
    <p data-samples="status" aria-live="polite"></p><progress data-samples="progress" hidden></progress>
    <template data-sample-chip-template><span class="chip"><img class="chip-thumbnail"><button type="button" class="chip-remove"></button></span></template>
  </div>`);
  const root = dom.window.document.getElementById('f');
  const { calls, uploader } = manualUploader();
  initSamplesUpload(root, sessionOk, dom.window.document, uploader);
  const q = (hook) => root.querySelector(`[data-samples="${hook}"]`);
  const choose = (file) => {
    Object.defineProperty(q('input'), 'files', { value: [file], configurable: true });
    q('input').dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  };
  return { root, q, choose, calls };
}

test('a sample upload shows the state, locks the chooser and the chips, then says done', async () => {
  const { root, q, choose, calls } = samplesSetup();
  choose(png);
  await flush();
  assert.equal(root.dataset.uploadState, 'uploading');
  assert.equal(q('status').textContent, 'Uploading sample...');
  assert.equal(q('input').disabled, true);
  assert.equal(root.querySelector('.chip-remove').disabled, true);
  calls[0].onProgress(0.5);
  assert.equal(q('progress').value, 0.5);
  calls[0].resolve({ ok: true, status: 200 });
  await flush();
  assert.equal(q('status').textContent, 'Sample uploaded');
  assert.equal(q('input').disabled, false);
  assert.equal(
    [...root.querySelectorAll('.chip-remove')].every((button) => !button.disabled),
    true,
  );
  assert.equal(root.querySelectorAll('.chip').length, 2);
  assert.equal(q('progress').hidden, true);
});

test('a failed sample upload clears the state and unlocks the controls', async () => {
  const { root, q, choose, calls } = samplesSetup();
  choose(png);
  await flush();
  calls[0].reject(new Error('offline'));
  await flush();
  assert.equal(q('status').textContent, '');
  assert.equal(q('input').disabled, false);
  assert.equal(root.querySelector('.chip-remove').disabled, false);
  assert.equal(q('error').textContent, 'Offline');
});

test('the indicator averages concurrent uploads and stays busy until the last one ends', () => {
  const dom = new JSDOM('<div id="r" data-text-uploading="Up" data-text-uploaded="Done"><p id="s"></p><progress id="p" hidden></progress></div>');
  const doc = dom.window.document;
  const root = doc.getElementById('r');
  const busyStates = [];
  const indicator = uploadIndicator(
    root,
    { status: doc.getElementById('s'), progress: doc.getElementById('p') },
    (busy) => busyStates.push(busy),
  );
  const first = indicator.begin();
  const second = indicator.begin();
  first.progress(0.2);
  assert.equal(doc.getElementById('p').hasAttribute('value'), false);
  second.progress(0.6);
  assert.equal(doc.getElementById('p').value, 0.4);
  first.end(true);
  assert.equal(root.dataset.uploadState, 'uploading');
  assert.equal(doc.getElementById('s').textContent, 'Up');
  second.end(true);
  assert.equal(root.dataset.uploadState, undefined);
  assert.equal(doc.getElementById('s').textContent, 'Done');
  assert.equal(busyStates.at(-1), false);
});

test('xhrUploader reports upload progress, resolves with the status, and rejects on a network error', async () => {
  class FakeXHR {
    static last;
    constructor() {
      FakeXHR.last = this;
      this.handlers = {};
      this.upload = { addEventListener: (name, fn) => (this.uploadHandlers = { ...this.uploadHandlers, [name]: fn }) };
    }
    open(method, url) {
      this.method = method;
      this.url = url;
    }
    addEventListener(name, fn) {
      this.handlers[name] = fn;
    }
    send(body) {
      this.body = body;
    }
  }
  const upload = xhrUploader({ XMLHttpRequest: FakeXHR });
  const seen = [];
  const done = upload('https://a.example/x', 'body', (fraction) => seen.push(fraction));
  const xhr = FakeXHR.last;
  assert.equal(xhr.method, 'POST');
  assert.equal(xhr.withCredentials, true);
  xhr.uploadHandlers.progress({ lengthComputable: true, loaded: 25, total: 100 });
  xhr.uploadHandlers.progress({ lengthComputable: false, loaded: 50, total: 0 });
  xhr.status = 201;
  xhr.handlers.load();
  assert.deepEqual(await done, { ok: true, status: 201 });
  assert.deepEqual(seen, [0.25]);

  const failed = upload('https://a.example/y', 'body');
  FakeXHR.last.handlers.error();
  await assert.rejects(failed);
});

test('progress events do not rewrite the status text, so it is announced once', async () => {
  const { q, choose, calls, root } = coverSetup();
  const doc = root.ownerDocument;
  const View = doc.defaultView;
  let writes = 0;
  const observer = new View.MutationObserver((records) => (writes += records.length));
  observer.observe(q('status'), { childList: true, characterData: true, subtree: true });
  choose(png);
  await flush();
  for (const fraction of [0.1, 0.2, 0.3, 0.4, 0.5]) calls[0].onProgress(fraction);
  await flush();
  assert.equal(writes, 1, 'the uploading text was written once');
  observer.disconnect();
});

test('the status moves to the saving text once the whole body is sent', async () => {
  const { q, choose, calls } = coverSetup();
  choose(png);
  await flush();
  calls[0].onProgress(0.5);
  assert.equal(q('status').textContent, 'Uploading cover...');
  calls[0].onProgress(1);
  assert.equal(q('status').textContent, 'Saving...');
});

test('the progress bar has an accessible name and the root is not aria-busy', async () => {
  const { root, q } = coverSetup();
  assert.equal(q('progress').getAttribute('aria-label'), 'Uploading cover...');
  assert.equal(root.hasAttribute('aria-busy'), false);
});

test('the control that had focus gets it back when the upload ends', async () => {
  const { q, choose, calls, root } = coverSetup();
  q('remove').hidden = false;
  q('remove').focus();
  assert.equal(root.ownerDocument.activeElement, q('remove'));
  choose(png);
  await flush();
  assert.equal(q('remove').disabled, true);
  calls[0].resolve({ ok: false, status: 500 });
  await flush();
  assert.equal(q('remove').disabled, false);
  assert.equal(root.ownerDocument.activeElement, q('remove'));
});

test('a second cover choice while an upload runs is ignored', async () => {
  const { choose, calls } = coverSetup();
  choose(png);
  await flush();
  choose(png);
  await flush();
  assert.equal(calls.length, 1);
});

test('a throw while adding a sample chip still releases the controls', async () => {
  const dom = new JSDOM(`<div id="f" data-samples-upload data-assets-url="https://a.example"
    data-user-sub="auth0-abc" data-session-url="/s/samples" data-max-samples="5"
    data-text-uploading="Uploading sample..." data-err-save="Not saved" data-text-alt="Sample">
    <div data-samples="list"></div><label data-samples="trigger"></label>
    <input type="file" data-samples="input"><p data-samples="error" hidden></p>
    <p data-samples="status"></p><progress data-samples="progress" hidden></progress>
    <template data-sample-chip-template></template></div>`);
  const root = dom.window.document.getElementById('f');
  const { calls, uploader } = manualUploader();
  initSamplesUpload(root, sessionOk, dom.window.document, uploader);
  const input = root.querySelector('[data-samples="input"]');
  Object.defineProperty(input, 'files', { value: [png], configurable: true });
  input.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  await flush();
  calls[0].resolve({ ok: true, status: 200 });
  await flush();
  assert.equal(input.disabled, false);
  assert.equal(root.dataset.uploadState, undefined);
});

test('uploadTimeoutFor reads whole seconds and ignores anything unusable', () => {
  const rootWith = (value) => ({ dataset: value === undefined ? {} : { uploadTimeout: value } });
  assert.equal(uploadTimeoutFor(rootWith(undefined)), DEFAULT_UPLOAD_TIMEOUT_MS);
  assert.equal(uploadTimeoutFor(rootWith('30')), 30000);
  for (const bad of ['-5', '0', 'abc', '']) {
    assert.equal(uploadTimeoutFor(rootWith(bad)), DEFAULT_UPLOAD_TIMEOUT_MS, bad);
  }
});

test('xhrUploader gives the request a timeout that ends through the network-error path', async () => {
  class FakeXHR {
    static last;
    constructor() {
      FakeXHR.last = this;
      this.handlers = {};
      this.upload = { addEventListener() {} };
    }
    open() {}
    addEventListener(name, fn) {
      this.handlers[name] = fn;
    }
    send() {}
  }
  const upload = xhrUploader({ XMLHttpRequest: FakeXHR });
  const done = upload('https://a.example/x', 'body');
  assert.equal(FakeXHR.last.timeout, DEFAULT_UPLOAD_TIMEOUT_MS);
  FakeXHR.last.handlers.timeout();
  await assert.rejects(done);
  const custom = xhrUploader({ XMLHttpRequest: FakeXHR }, 5000);
  custom('https://a.example/y', 'body').catch(() => {});
  assert.equal(FakeXHR.last.timeout, 5000);
});
