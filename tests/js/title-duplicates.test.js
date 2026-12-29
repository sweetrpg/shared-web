import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { initTitleDuplicates } from '../../src/static/js/catalog/title-duplicates.js';

const html = (value = '') => `<div id="r" data-title-duplicates data-url="/catalog/volumes/new/title-matches"
  data-text-prefix="Already listed:" data-systems-selector="#sys">
  <input data-title-input value="${value}"><p data-title-notice role="status" hidden></p>
</div><div id="sys"><span class="chip" data-id="s1"></span><span class="chip" data-id="s2"></span></div>`;

function setup(reply, { value = '' } = {}) {
  const dom = new JSDOM(html(value));
  const { document, Event } = dom.window;
  const calls = [];
  const fetchFn = async (url, init) => {
    calls.push({ url, init });
    return reply(url);
  };
  const root = document.getElementById('r');
  initTitleDuplicates(root, fetchFn, 0);
  const input = root.querySelector('[data-title-input]');
  const notice = root.querySelector('[data-title-notice]');
  const type = (text) => {
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
  return { calls, type, notice, settle };
}

const ok = (matches) => () => ({ ok: true, json: async () => ({ matches }) });

test('a match shows a non-blocking notice with a link per volume', async () => {
  const { type, notice, settle } = setup(ok([{ title: 'Dungeon Guide', url: '/catalog/volumes/v1' }]));
  type('Dungeon Guide');
  await settle();
  assert.equal(notice.hidden, false);
  assert.equal(notice.textContent, 'Already listed: Dungeon Guide');
  assert.equal(notice.querySelector('a').getAttribute('href'), '/catalog/volumes/v1');
});

test('the request carries the trimmed title and the selected systems', async () => {
  const { type, calls, settle } = setup(ok([]));
  type('  Dungeon Guide ');
  await settle();
  const query = new URL(calls[0].url, 'http://x').searchParams;
  assert.equal(query.get('title'), 'Dungeon Guide');
  assert.deepEqual(query.getAll('system'), ['s1', 's2']);
  assert.equal(calls[0].init.credentials, 'include');
});

test('no match hides the notice', async () => {
  const { type, notice, settle } = setup(ok([]));
  type('Unique');
  await settle();
  assert.equal(notice.hidden, true);
});

test('an empty title asks nothing and hides the notice', async () => {
  const { type, calls, notice, settle } = setup(ok([{ title: 'x', url: '/x' }]));
  type('x');
  await settle();
  assert.equal(notice.hidden, false);
  type('   ');
  await settle();
  assert.equal(calls.length, 1);
  assert.equal(notice.hidden, true);
});

test('markup in a title is shown as text', async () => {
  const { type, notice, settle } = setup(ok([{ title: '<img src=x onerror=y>', url: '/v' }]));
  type('a');
  await settle();
  assert.equal(notice.querySelector('img'), null);
  assert.equal(notice.querySelector('a').textContent, '<img src=x onerror=y>');
});

test('a failed request, a non-2xx reply and a malformed reply hide the notice quietly', async () => {
  for (const reply of [
    () => Promise.reject(new Error('offline')),
    () => ({ ok: false, status: 500, json: async () => ({}) }),
    () => ({ ok: true, json: async () => ({ matches: 'nope' }) }),
  ]) {
    const { type, notice, settle } = setup(reply);
    type('a');
    await settle();
    assert.equal(notice.hidden, true);
  }
});

test('a slow earlier reply cannot overwrite a newer answer', async () => {
  let release;
  const slow = new Promise((resolve) => (release = resolve));
  let n = 0;
  const { type, notice, settle } = setup(() => {
    n += 1;
    return n === 1
      ? slow.then(() => ({ ok: true, json: async () => ({ matches: [{ title: 'Old', url: '/o' }] }) }))
      : { ok: true, json: async () => ({ matches: [] }) };
  });
  type('first');
  await settle();
  type('second');
  await settle();
  release();
  await settle();
  assert.equal(notice.hidden, true);
});

test('a title already in the field is checked on load', async () => {
  const { notice, settle } = setup(ok([{ title: 'Saved', url: '/s' }]), { value: 'Saved' });
  await settle();
  assert.equal(notice.hidden, false);
});

test('a missing url throws so safeInit marks the root failed', () => {
  const dom = new JSDOM('<div id="r" data-title-duplicates><input data-title-input><p data-title-notice></p></div>');
  assert.throws(() => initTitleDuplicates(dom.window.document.getElementById('r'), async () => ({}), 0));
});
