import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { initSamplesUpload } from '../../src/static/js/catalog/samples-upload.js';

const chip = (id) =>
  `<span class="chip" data-id="${id}"><img class="chip-thumbnail"><button type="button" class="chip-remove"></button></span>`;
const html = (existing = []) => `<div id="f" data-samples-upload data-assets-url="https://a.example"
  data-user-sub="auth0-abc" data-session-url="/c/volumes/new/edit/session/samples"
  data-max-samples="2" data-err-cap="At most {n}" data-err-type="Bad type" data-err-size="Too big"
  data-err-upload="Failed" data-err-limit="Limit" data-err-unavailable="Down" data-err-save="Not saved"
  data-err-network="Offline" data-text-alt="Sample" data-label-remove-prefix="Remove">
  <div data-samples="list">${existing.map(chip).join('')}</div>
  <label data-samples="trigger"></label><input type="file" data-samples="input">
  <p data-samples="error" hidden></p>
  <template data-sample-chip-template>${chip('')}</template></div>`;

function setup(fetchFn, existing) {
  const dom = new JSDOM(html(existing));
  const field = dom.window.document.getElementById('f');
  initSamplesUpload(field, fetchFn);
  const q = (hook) => field.querySelector(`[data-samples="${hook}"]`);
  const choose = (file) => {
    Object.defineProperty(q('input'), 'files', { value: [file], configurable: true });
    q('input').dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  };
  const flush = () => new Promise((r) => setTimeout(r, 0));
  const ids = () => [...field.querySelectorAll('.chip')].map((c) => c.dataset.id);
  return { dom, field, q, choose, flush, ids };
}

const png = { type: 'image/png', size: 100 };
const recorder = () => {
  const list = [];
  return {
    list,
    fn: async (url, opts = {}) => {
      list.push({ url, method: opts.method, body: opts.body });
      return { ok: true, status: 200 };
    },
  };
};

test('a sample uploads to a unique sample-staged name and the full list is saved', async () => {
  const { list, fn } = recorder();
  const { field, choose, flush, ids } = setup(fn, ['auth0-abc-1']);
  choose(png);
  await flush();
  assert.match(list[0].url, /^https:\/\/a\.example\/asset\/sample-staged\/auth0-abc-\d+$/);
  const saved = JSON.parse(list[1].body).sampleAssetIds;
  assert.equal(saved.length, 2);
  assert.equal(saved[0], 'auth0-abc-1');
  assert.deepEqual(ids(), saved);
  assert.equal(field.dataset.saveState, 'saved');
  assert.equal(field.querySelectorAll('.chip-remove')[1].getAttribute('aria-label'), 'Remove Sample');
});

test('the cap, type and size are checked before any request', async () => {
  const { list, fn } = recorder();
  const { q, choose, flush } = setup(fn, ['a-1', 'a-2']);
  choose(png);
  await flush();
  assert.equal(q('error').textContent, 'At most 2');
  assert.equal(q('input').disabled, true);
  const second = setup(fn);
  second.choose({ type: 'image/gif', size: 1 });
  await second.flush();
  assert.equal(second.q('error').textContent, 'Bad type');
  second.choose({ type: 'image/png', size: 9 * 1024 * 1024 });
  await second.flush();
  assert.equal(second.q('error').textContent, 'Too big');
  assert.equal(list.length, 0);
});

test('upload failures show the message for their status', async () => {
  for (const [status, text] of [
    [409, 'Limit (HTTP 409)'],
    [503, 'Down (HTTP 503)'],
    [500, 'Failed (HTTP 500)'],
  ]) {
    const { q, choose, flush, ids } = setup(async () => ({ ok: false, status }));
    choose(png);
    await flush();
    assert.equal(q('error').textContent, text);
    assert.deepEqual(ids(), []);
  }
});

test('a session that rejects the list removes the chip and deletes the file', async () => {
  const list = [];
  const { q, choose, flush, ids } = setup(async (url, opts = {}) => {
    list.push({ url, method: opts.method });
    return { ok: !url.includes('/session/'), status: 200 };
  });
  choose(png);
  await flush();
  assert.deepEqual(ids(), []);
  assert.equal(q('error').textContent, 'Not saved');
  assert.ok(list.some((c) => c.method === 'DELETE'));
});

test('removing a chip saves the shorter list, then deletes the file', async () => {
  const { list, fn } = recorder();
  const { field, flush, ids } = setup(fn, ['a-1', 'a-2']);
  field.querySelector('.chip-remove').dispatchEvent(new field.ownerDocument.defaultView.MouseEvent('click'));
  await flush();
  assert.deepEqual(ids(), ['a-2']);
  assert.deepEqual(JSON.parse(list[0].body), { sampleAssetIds: ['a-2'] });
  assert.ok(list.some((c) => c.method === 'DELETE' && c.url.endsWith('/a-1')));
});

test('a rejected removal puts the chip back', async () => {
  const { field, q, flush, ids } = setup(async () => ({ ok: false, status: 500 }), ['a-1', 'a-2']);
  field.querySelector('.chip-remove').dispatchEvent(new field.ownerDocument.defaultView.MouseEvent('click'));
  await flush();
  assert.deepEqual(ids(), ['a-1', 'a-2']);
  assert.equal(q('error').textContent, 'Not saved');
});

function controlled() {
  const uploads = [];
  const sessions = [];
  const deletes = [];
  const fn = async (url, opts = {}) => {
    if (opts.method === 'DELETE') {
      deletes.push(url);
      return { ok: true, status: 200 };
    }
    if (url.includes('/session/')) {
      return new Promise((resolve) => sessions.push({ body: JSON.parse(opts.body), resolve }));
    }
    return new Promise((resolve) => uploads.push({ url, resolve }));
  };
  return { fn, uploads, sessions, deletes };
}

test('a network error during upload deletes the staged name it may have created', async () => {
  const deletes = [];
  const { q, choose, flush, ids } = setup(async (url, opts = {}) => {
    if (opts.method === 'DELETE') {
      deletes.push(url);
      return { ok: true, status: 200 };
    }
    throw new Error('offline');
  });
  choose(png);
  await flush();
  assert.equal(q('error').textContent, 'Offline');
  assert.deepEqual(ids(), []);
  assert.equal(deletes.length, 1);
  assert.match(deletes[0], /\/asset\/sample-staged\/auth0-abc-\d+$/);
});

test('a refused save does not leak into the next save', async () => {
  const { fn, uploads, sessions, deletes } = controlled();
  const { choose, flush, ids } = setup(fn);
  choose(png);
  await flush();
  uploads[0].resolve({ ok: true, status: 200 });
  await flush();
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].body.sampleAssetIds.length, 1);
  sessions[0].resolve({ ok: false, status: 500 });
  await flush();
  assert.equal(deletes.length, 1);
  assert.deepEqual(ids(), []);
  choose(png);
  await flush();
  uploads[1].resolve({ ok: true, status: 200 });
  await flush();
  assert.equal(sessions.length, 2);
  assert.equal(sessions[1].body.sampleAssetIds.length, 1);
  assert.notEqual(sessions[1].body.sampleAssetIds[0], sessions[0].body.sampleAssetIds[0]);
  sessions[1].resolve({ ok: true, status: 200 });
  await flush();
  assert.equal(ids().length, 1);
});

test('a second selection while an upload runs is ignored, not queued', async () => {
  const { fn, uploads } = controlled();
  const { q, choose, flush } = setup(fn);
  choose(png);
  await flush();
  assert.equal(q('input').disabled, true);
  choose(png);
  await flush();
  assert.equal(uploads.length, 1);
  assert.equal(q('input').value, '');
});

test('the cap holds across uploads, one at a time', async () => {
  const { fn, uploads, sessions } = controlled();
  const { q, choose, flush } = setup(fn);
  for (let i = 0; i < 2; i += 1) {
    choose(png);
    await flush();
    uploads[i].resolve({ ok: true, status: 200 });
    await flush();
    sessions[i].resolve({ ok: true, status: 200 });
    await flush();
  }
  assert.equal(q('input').disabled, true);
  choose(png);
  await flush();
  assert.equal(uploads.length, 2);
  assert.equal(q('error').textContent, 'At most 2');
});

test('a missing hook throws so safeInit marks the root failed', () => {
  const { document } = new JSDOM(
    '<div id="f" data-samples-upload data-assets-url="a" data-user-sub="u" data-session-url="s"></div>',
  ).window;
  assert.throws(() => initSamplesUpload(document.getElementById('f'), async () => ({})), /hook missing/);
});
