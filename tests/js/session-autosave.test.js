import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { initSessionAutosave } from '../../src/static/js/catalog/session-autosave.js';

const html = `<form id="f" data-session-autosave data-session-fields-url="/catalog/volumes/new/edit/session/fields"
  data-text-saved="Draft saved" data-text-failed="Draft not saved">
  <input id="title" name="title" data-autosave-field>
  <input id="plain" name="other">
  <p data-autosave-status></p></form>`;

function setup(fetchFn) {
  const dom = new JSDOM(html);
  const { document, Event } = dom.window;
  const root = document.getElementById('f');
  initSessionAutosave(root, fetchFn);
  const change = (id, value) => {
    const el = document.getElementById(id);
    el.value = value;
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const flush = () => new Promise((r) => setTimeout(r, 0));
  return { document, root, change, flush };
}

test('posts the changed field to the session fields URL and reports saved', async () => {
  const calls = [];
  const { root, change, flush, document } = setup(async (url, opts) => {
    calls.push({ url, opts });
    return { ok: true };
  });
  change('title', 'Dungeon World');
  await flush();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/catalog/volumes/new/edit/session/fields');
  assert.equal(calls[0].opts.body, 'title=Dungeon+World');
  assert.equal(root.dataset.saveState, 'saved');
  assert.equal(document.querySelector('[data-autosave-status]').textContent, 'Draft saved');
});

test('a non-2xx response reports failed', async () => {
  const { root, change, flush, document } = setup(async () => ({ ok: false }));
  change('title', 'x');
  await flush();
  assert.equal(root.dataset.saveState, 'failed');
  assert.equal(document.querySelector('[data-autosave-status]').textContent, 'Draft not saved');
});

test('a network error reports failed without throwing', async () => {
  const { root, change, flush } = setup(async () => {
    throw new Error('offline');
  });
  change('title', 'x');
  await flush();
  assert.equal(root.dataset.saveState, 'failed');
});

test('controls without data-autosave-field are ignored', async () => {
  let called = false;
  const { change, flush } = setup(async () => {
    called = true;
    return { ok: true };
  });
  change('plain', 'x');
  await flush();
  assert.equal(called, false);
});

test('an unnamed autosave control is ignored', async () => {
  let called = false;
  const dom = new JSDOM(
    '<form id="f" data-session-fields-url="/u"><input id="n" data-autosave-field></form>',
  );
  const { document, Event } = dom.window;
  initSessionAutosave(document.getElementById('f'), async () => {
    called = true;
    return { ok: true };
  });
  const el = document.getElementById('n');
  el.value = 'x';
  el.dispatchEvent(new Event('change', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(called, false);
});

test('a slow earlier save does not overwrite the newest state', async () => {
  const resolvers = [];
  const { root, change, flush } = setup(
    () => new Promise((resolve) => resolvers.push(resolve)),
  );
  change('title', 'a');
  change('title', 'b');
  resolvers[1]({ ok: true });
  await flush();
  resolvers[0]({ ok: false });
  await flush();
  assert.equal(root.dataset.saveState, 'saved');
});

test('a missing URL throws so safeInit marks the root failed', () => {
  const { document } = new JSDOM('<form id="f" data-session-autosave></form>').window;
  assert.throws(() => initSessionAutosave(document.getElementById('f'), async () => ({})));
});
