import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { initEntityCreatePopup } from '../../src/static/js/catalog/entity-create-popup.js';

const html = `<div data-entity-type="publisher"><script class="picker-options" type="application/json">[{"id":"p1","name":"Acme Press"}]</script></div>
<div id="root" hidden data-entity-create-popup data-entity-type="publisher" data-create-url="/c/volumes/v1/create-entity"
  data-text-create="Create" data-text-anyway="Create anyway" data-text-prefix="Already exists:"
  data-text-name-required="Name is required." data-text-failed="Could not create." data-pending-marker="pending">
  <input data-popup="name"><input data-popup-field="website">
  <p data-popup="error" hidden></p><p data-popup="duplicates" hidden></p>
  <button data-popup="submit">Create</button><button data-popup="cancel">Cancel</button>
</div>`;

function setup(response = { ok: true, data: { id: 'p9', name: 'New Co' } }, options = {}) {
  const dom = new JSDOM(html);
  const { document } = dom.window;
  const calls = [];
  dom.window.fetch = (url, init) => {
    calls.push({ url, init });
    if (options.reject) return Promise.reject(new Error('offline'));
    if (options.hold) return new Promise(() => {});
    return Promise.resolve({ ok: response.ok, json: () => Promise.resolve(response.data) });
  };
  const root = document.getElementById('root');
  initEntityCreatePopup(root, document, options.loadDuplicates);
  const q = (name) => root.querySelector(`[data-popup="${name}"]`);
  const type = (value) => {
    q('name').value = value;
    q('name').dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  };
  const click = (name) => q(name).dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  const open = () =>
    document.dispatchEvent(new dom.window.CustomEvent('show-entity-create', { detail: { entityType: 'publisher' } }));
  return { dom, document, root, q, type, click, open, calls };
}
const settle = () => new Promise((r) => setTimeout(r, 0));

test('show-entity-create for its type opens the popup; another type does not', () => {
  const { dom, document, root, open } = setup();
  document.dispatchEvent(new dom.window.CustomEvent('show-entity-create', { detail: { entityType: 'studio' } }));
  assert.equal(root.hidden, true);
  open();
  assert.equal(root.hidden, false);
});

test('an empty name shows the required message and sends nothing', () => {
  const { q, click, calls } = setup();
  click('submit');
  assert.equal(q('error').textContent, 'Name is required.');
  assert.equal(q('error').hidden, false);
  assert.equal(calls.length, 0);
});

test('a matching listed name warns once, then creates on the second click', async () => {
  const { q, type, click, calls } = setup();
  await settle();
  type('acme press');
  click('submit');
  assert.equal(q('duplicates').hidden, false);
  assert.equal(q('duplicates').textContent, 'Already exists: Acme Press');
  assert.equal(q('submit').textContent, 'Create anyway');
  assert.equal(calls.length, 0);
  click('submit');
  assert.equal(calls.length, 1);
});

test('editing the name clears the warning', async () => {
  const { q, type, click } = setup();
  await settle();
  type('Acme Press');
  click('submit');
  type('Acme Press 2');
  assert.equal(q('duplicates').hidden, true);
  assert.equal(q('submit').textContent, 'Create');
});

test('a create posts the type and trimmed fields, announces the record, and closes', async () => {
  const { dom, document, root, q, type, click, open, calls } = setup();
  await settle();
  open();
  type('  New Co ');
  root.querySelector('[data-popup-field="website"]').value = ' https://x.test ';
  let created = null;
  document.addEventListener('entity-created', (e) => {
    created = e.detail;
  });
  click('submit');
  await settle();
  assert.equal(calls[0].url, '/c/volumes/v1/create-entity');
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    entityType: 'publisher',
    fields: { name: 'New Co', website: 'https://x.test' },
  });
  assert.deepEqual(created, { id: 'p9', name: 'New Co', entityType: 'publisher' });
  assert.equal(root.hidden, true);
  assert.equal(q('name').value, '');
});

test('a refused create shows the server message, or the failure text when it has none', async () => {
  const refused = setup({ ok: false, data: { message: 'Name taken.' } });
  refused.type('X');
  refused.click('submit');
  await settle();
  assert.equal(refused.q('error').textContent, 'Name taken.');
  const silent = setup({ ok: false, data: {} });
  silent.type('X');
  silent.click('submit');
  await settle();
  assert.equal(silent.q('error').textContent, 'Could not create.');
  assert.equal(silent.q('submit').disabled, false);
});

test('Escape closes and resets the popup', () => {
  const { dom, root, q, type, open } = setup();
  open();
  type('Draft');
  root.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(root.hidden, true);
  assert.equal(q('name').value, '');
});

test('when the duplicates module fails to load, a matching name is created without a warning', async () => {
  const { q, type, click, calls } = setup(undefined, {
    loadDuplicates: () => Promise.reject(new Error('404')),
  });
  await settle();
  type('Acme Press');
  click('submit');
  assert.equal(q('duplicates').hidden, true);
  assert.equal(calls.length, 1);
});

test('while a create is in flight the button is disabled and Enter sends no second request', () => {
  const { dom, q, type, click, calls } = setup(undefined, { hold: true });
  type('New Co');
  click('submit');
  assert.equal(q('submit').disabled, true);
  // A disabled button ignores a user's click and the script's own click() from the Enter handler.
  q('name').dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  q('submit').click();
  assert.equal(calls.length, 1);
});

test('a network error shows the failure text and re-enables the button', async () => {
  const { q, type, click, calls } = setup(undefined, { reject: true });
  type('New Co');
  click('submit');
  await settle();
  assert.equal(q('error').textContent, 'Could not create.');
  assert.equal(q('error').hidden, false);
  assert.equal(q('submit').disabled, false);
  assert.equal(calls.length, 1);
});

const key = (dom, el, k, shiftKey = false) => {
  const event = new dom.window.KeyboardEvent('keydown', {
    key: k,
    shiftKey,
    bubbles: true,
    cancelable: true,
  });
  el.dispatchEvent(event);
  return event;
};

test('opening moves focus to the name field and closing returns it to the opener', () => {
  const { dom, document, root, q, open } = setup();
  const trigger = document.createElement('input');
  document.body.appendChild(trigger);
  trigger.focus();
  open();
  assert.equal(document.activeElement, q('name'));
  key(dom, q('name'), 'Escape');
  assert.equal(root.hidden, true);
  assert.equal(document.activeElement, trigger);
});

test('Tab wraps from the last control to the first and Shift+Tab the other way', () => {
  const { dom, document, q, open } = setup();
  open();
  q('cancel').focus();
  const forward = key(dom, q('cancel'), 'Tab');
  assert.equal(forward.defaultPrevented, true);
  assert.equal(document.activeElement, q('name'));
  const back = key(dom, q('name'), 'Tab', true);
  assert.equal(back.defaultPrevented, true);
  assert.equal(document.activeElement, q('cancel'));
});

test('Tab inside the dialog away from the ends is left to the browser', () => {
  const { dom, q, open } = setup();
  open();
  assert.equal(key(dom, q('name'), 'Tab').defaultPrevented, false);
});

test('a created entity closes the dialog and restores focus before the picker is told', async () => {
  const { document, q, type, click, open } = setup();
  const trigger = document.createElement('input');
  document.body.appendChild(trigger);
  trigger.focus();
  let focusedWhenAnnounced;
  document.addEventListener('entity-created', () => (focusedWhenAnnounced = document.activeElement));
  open();
  type('New Co');
  click('submit');
  await settle();
  assert.equal(focusedWhenAnnounced, trigger);
});
