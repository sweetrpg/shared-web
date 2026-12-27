import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { initStagedCoverReclaim } from '../../src/static/js/catalog/staged-cover-reclaim.js';

const html = `<form id="f" data-reclaim-staged-cover data-assets-url="https://a.test/assets" data-staged-cover-path="asset/cover-staged/u-1"></form>`;

function setup(fetchImpl) {
  const dom = new JSDOM(html);
  const calls = [];
  dom.window.fetch = (url, init) => {
    calls.push({ url, init });
    return fetchImpl();
  };
  const form = dom.window.document.getElementById('f');
  initStagedCoverReclaim(form);
  return { dom, form, calls };
}

test('submitting sends a keepalive DELETE for the staged cover with credentials', () => {
  const { dom, form, calls } = setup(() => Promise.resolve({ ok: true }));
  form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://a.test/assets/asset/cover-staged/u-1');
  assert.deepEqual(calls[0].init, { method: 'DELETE', credentials: 'include', keepalive: true });
});

test('a failed request is ignored and does not block the submit', async () => {
  const { dom, form } = setup(() => Promise.reject(new Error('offline')));
  const event = new dom.window.Event('submit', { bubbles: true, cancelable: true });
  form.dispatchEvent(event);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(event.defaultPrevented, false);
});
