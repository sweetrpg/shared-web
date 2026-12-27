import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { initSubmitGuard } from '../../src/static/js/catalog/submit-guard.js';

const html = `<form id="f" data-submit-guard>
  <input id="title" name="title"><input id="filter" type="text">
  <input id="agree" type="checkbox"><input id="pick" type="file"><input id="email" type="email">
  <textarea id="notes" name="notes"></textarea>
  <button id="go" type="submit">Go</button></form>`;

function setup() {
  const dom = new JSDOM(html);
  const { document, KeyboardEvent, Event } = dom.window;
  const form = document.getElementById('f');
  initSubmitGuard(form);
  const key = (id, k = 'Enter') => {
    const event = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
    document.getElementById(id).dispatchEvent(event);
    return event;
  };
  const submit = () => {
    const event = new Event('submit', { bubbles: true, cancelable: true });
    form.dispatchEvent(event);
    return event;
  };
  return { dom, form, key, submit };
}

test('Enter in a text input is cancelled', () => {
  const { key } = setup();
  assert.equal(key('title').defaultPrevented, true);
  assert.equal(key('filter').defaultPrevented, true);
});

test('Enter in other text-like types is cancelled; checkbox and file inputs are left alone', () => {
  const { key } = setup();
  assert.equal(key('email').defaultPrevented, true);
  assert.equal(key('agree').defaultPrevented, false);
  assert.equal(key('pick').defaultPrevented, false);
});

test('Enter in a textarea and other keys in an input are left alone', () => {
  const { key } = setup();
  assert.equal(key('notes').defaultPrevented, false);
  assert.equal(key('title', 'a').defaultPrevented, false);
});

test('the first submit goes through and marks the form; the second is cancelled', () => {
  const { form, submit } = setup();
  assert.equal(submit().defaultPrevented, false);
  assert.equal(form.hasAttribute('data-submitting'), true);
  assert.equal(submit().defaultPrevented, true);
});

test('a page restored from the back/forward cache can submit again', () => {
  const { dom, form, submit } = setup();
  submit();
  const restored = new dom.window.Event('pageshow');
  restored.persisted = true;
  dom.window.dispatchEvent(restored);
  assert.equal(form.hasAttribute('data-submitting'), false);
  assert.equal(submit().defaultPrevented, false);
});

test('a normal pageshow does not clear the mark', () => {
  const { dom, form, submit } = setup();
  submit();
  const shown = new dom.window.Event('pageshow');
  shown.persisted = false;
  dom.window.dispatchEvent(shown);
  assert.equal(form.hasAttribute('data-submitting'), true);
});

test('a submit cancelled by a later listener releases the mark so the form can submit again', async () => {
  const { form, submit } = setup();
  form.addEventListener('submit', (event) => event.preventDefault());
  assert.equal(submit().defaultPrevented, true);
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(form.hasAttribute('data-submitting'), false);
});

test('a submit that goes through keeps the mark after the release check', async () => {
  const { form, submit } = setup();
  submit();
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(form.hasAttribute('data-submitting'), true);
});

test('a blocked second submit does not reset the mark', async () => {
  const { form, submit } = setup();
  submit();
  assert.equal(submit().defaultPrevented, true);
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(form.hasAttribute('data-submitting'), true);
});
