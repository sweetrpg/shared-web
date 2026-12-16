import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { initCoverUpload } from '../../src/static/js/catalog/cover-upload.js';

const html = (stagedId = '') => `<form id="discard"></form>
<div id="f" data-cover-upload data-assets-url="https://a.example" data-user-sub="auth0-abc"
  data-session-url="/c/volumes/new/edit/session/cover" data-staged-id="${stagedId}"
  data-live-cover-path="asset/cover/live.png" data-discard-form-id="discard"
  data-err-upload="Upload failed" data-err-auth="Sign in" data-err-record="Not saved"
  data-err-network="Offline" data-err-type="Bad type" data-err-size="Too big"
  data-err-limit="Limit reached" data-err-unavailable="Unavailable" data-err-remove="Cannot remove">
  <img data-cover="image" src="x">
  <input type="file" data-cover="input">
  <button type="button" data-cover="remove">x</button>
  <p data-cover="error" hidden></p></div>`;

function setup(fetchFn, stagedId) {
  const dom = new JSDOM(html(stagedId));
  const { document } = dom.window;
  const root = document.getElementById('f');
  initCoverUpload(root, fetchFn);
  const q = (hook) => root.querySelector(`[data-cover="${hook}"]`);
  const choose = (file) => {
    Object.defineProperty(q('input'), 'files', { value: [file], configurable: true });
    q('input').dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  };
  const flush = () => new Promise((r) => setTimeout(r, 0));
  return { dom, document, root, q, choose, flush };
}

const png = { type: 'image/png', size: 100, name: 'c.png' };
const calls = () => {
  const list = [];
  const fn = async (url, opts = {}) => {
    list.push({ url, method: opts.method, body: opts.body });
    return { ok: true, status: 200 };
  };
  return { list, fn };
};

test('an upload goes to a unique cover-staged name and is recorded in the session', async () => {
  const { list, fn } = calls();
  const { root, q, choose, flush } = setup(fn);
  choose(png);
  await flush();
  assert.match(list[0].url, /^https:\/\/a\.example\/asset\/cover-staged\/auth0-abc-\d+$/);
  assert.equal(list[0].method, 'POST');
  assert.equal(list[1].url, '/c/volumes/new/edit/session/cover');
  const id = JSON.parse(list[1].body).assetId;
  assert.match(id, /^auth0-abc-\d+$/);
  assert.equal(q('remove').hidden, false);
  assert.match(q('image').src, /cover-staged\/auth0-abc-\d+\?t=/);
  assert.equal(root.dataset.saveState, 'saved');
});

test('replacing a staged cover deletes the previous file', async () => {
  const { list, fn } = calls();
  const { q, choose, flush } = setup(fn, 'auth0-abc-1');
  choose(png);
  await flush();
  const del = list.find((c) => c.method === 'DELETE');
  assert.equal(del.url, 'https://a.example/asset/cover-staged/auth0-abc-1');
  assert.equal(q('remove').hidden, false);
});

test('a wrong type or size is refused before any request', async () => {
  const { list, fn } = calls();
  const { q, choose, flush } = setup(fn);
  choose({ type: 'image/gif', size: 10 });
  await flush();
  assert.equal(q('error').textContent, 'Bad type');
  choose({ type: 'image/png', size: 9 * 1024 * 1024 });
  await flush();
  assert.equal(q('error').textContent, 'Too big');
  assert.equal(list.length, 0);
});

test('upload failures show the message for their status', async () => {
  for (const [status, text] of [
    [401, 'Sign in (HTTP 401)'],
    [409, 'Limit reached (HTTP 409)'],
    [503, 'Unavailable (HTTP 503)'],
    [500, 'Upload failed (HTTP 500)'],
  ]) {
    const { q, choose, flush } = setup(async () => ({ ok: false, status }));
    choose(png);
    await flush();
    assert.equal(q('error').textContent, text);
    assert.equal(q('remove').hidden, true);
  }
});

test('a network error shows the network message', async () => {
  const { q, choose, flush } = setup(async () => {
    throw new Error('offline');
  });
  choose(png);
  await flush();
  assert.equal(q('error').textContent, 'Offline');
});

test('a session that rejects the name keeps the uploaded file and shows the record error', async () => {
  const list = [];
  const { root, q, choose, flush } = setup(async (url, opts = {}) => {
    list.push({ url, method: opts.method });
    return { ok: url.includes('/session/') ? false : true, status: 200 };
  });
  choose(png);
  await flush();
  assert.equal(q('error').textContent, 'Not saved');
  assert.equal(list.some((c) => c.method === 'DELETE'), false);
  assert.equal(q('remove').hidden, true);
  assert.equal(root.dataset.saveState, 'failed');
});

test('removing the staged cover clears the session, deletes the file, and restores the live cover', async () => {
  const { list, fn } = calls();
  const { q, click, flush } = (() => {
    const s = setup(fn, 'auth0-abc-7');
    return { ...s, click: () => s.q('remove').dispatchEvent(new s.dom.window.MouseEvent('click')) };
  })();
  click();
  await flush();
  assert.equal(JSON.parse(list[0].body).assetId, '');
  assert.ok(list.some((c) => c.method === 'DELETE' && c.url.endsWith('/auth0-abc-7')));
  assert.match(q('image').src, /^https:\/\/a\.example\/asset\/cover\/live\.png\?t=/);
  assert.equal(q('remove').hidden, true);
});

test('removing with no live cover shows the placeholder', async () => {
  const dom = new JSDOM(
    html('auth0-abc-5').replace('data-live-cover-path="asset/cover/live.png"', 'data-placeholder-url="https://s.example/p.png"'),
  );
  const root = dom.window.document.getElementById('f');
  initCoverUpload(root, async () => ({ ok: true, status: 200 }));
  root.querySelector('[data-cover="remove"]').dispatchEvent(new dom.window.MouseEvent('click'));
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(root.querySelector('[data-cover="image"]').src, 'https://s.example/p.png');
});

test('discarding the draft deletes a staged cover', async () => {
  const { list, fn } = calls();
  const { document, dom } = setup(fn, 'auth0-abc-9');
  document.getElementById('discard').dispatchEvent(new dom.window.Event('submit'));
  assert.equal(list[0].method, 'DELETE');
  assert.ok(list[0].url.endsWith('/auth0-abc-9'));
});

test('a network error during upload deletes the staged name it may have created', async () => {
  const deletes = [];
  const { q, choose, flush } = setup(async (url, opts = {}) => {
    if (opts.method === 'DELETE') {
      deletes.push(url);
      return { ok: true, status: 200 };
    }
    throw new Error('offline');
  });
  choose(png);
  await flush();
  assert.equal(q('error').textContent, 'Offline');
  assert.equal(deletes.length, 1);
  assert.match(deletes[0], /\/asset\/cover-staged\/auth0-abc-\d+$/);
});

test('a network error recording the name keeps the uploaded file the session may hold', async () => {
  const deletes = [];
  const { q, choose, flush } = setup(async (url, opts = {}) => {
    if (opts.method === 'DELETE') {
      deletes.push(url);
      return { ok: true, status: 200 };
    }
    if (url.includes('/session/')) throw new Error('offline');
    return { ok: true, status: 200 };
  });
  choose(png);
  await flush();
  assert.equal(q('error').textContent, 'Offline');
  assert.deepEqual(deletes, []);
});

test('a second upload waits for the first, so the later choice wins', async () => {
  const uploads = [];
  const sessionBodies = [];
  const { choose, flush } = setup(async (url, opts = {}) => {
    if (opts.method === 'DELETE') return { ok: true, status: 200 };
    if (url.includes('/session/')) {
      sessionBodies.push(JSON.parse(opts.body).assetId);
      return { ok: true, status: 200 };
    }
    return new Promise((resolve) => uploads.push({ url, resolve }));
  });
  choose(png);
  choose(png);
  await flush();
  assert.equal(uploads.length, 1);
  uploads[0].resolve({ ok: true, status: 200 });
  await flush();
  assert.equal(uploads.length, 2);
  uploads[1].resolve({ ok: true, status: 200 });
  await flush();
  assert.equal(sessionBodies.length, 2);
  assert.ok(sessionBodies[1].endsWith(uploads[1].url.split('/').pop()));
});

test('a missing hook throws so safeInit marks the root failed', () => {
  const { document } = new JSDOM(
    '<div id="f" data-cover-upload data-assets-url="a" data-user-sub="u" data-session-url="s"></div>',
  ).window;
  assert.throws(() => initCoverUpload(document.getElementById('f'), async () => ({})), /hook missing/);
});
