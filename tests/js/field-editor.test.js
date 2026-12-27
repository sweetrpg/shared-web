import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { initFieldEditor } from '../../src/static/js/catalog/field-editor.js';
import { safeInit } from '../../src/static/js/catalog/safe-init.js';

const html = `<form id="f" data-field-editor data-session-fields-url="/s/fields">
  <div class="field-row" data-field="title" data-field-type="line">
    <h1 class="field-display">Rusthaven</h1>
    <input class="field-input" name="title" value="Rusthaven" hidden>
    <button type="button" class="field-edit-trigger">edit</button>
    <button type="button" class="field-accept-trigger" hidden>ok</button>
    <button type="button" class="field-cancel-trigger" hidden>no</button>
  </div>
  <div class="field-row" data-field="notes" data-field-type="block" data-label="Notes:" data-empty-text="No notes yet." data-empty-class="empty">
    <p class="field-display">Old</p>
    <textarea class="field-input" name="notes" hidden>Old</textarea>
    <button type="button" class="field-edit-trigger">edit</button>
    <button type="button" class="field-accept-trigger" hidden>ok</button>
    <button type="button" class="field-cancel-trigger" hidden>no</button>
  </div>
</form>`;

function setup(respond = () => Promise.resolve({ ok: true })) {
  const dom = new JSDOM(html);
  const { document } = dom.window;
  const calls = [];
  dom.window.fetch = (url, init) => {
    calls.push({ url, init });
    return respond();
  };
  initFieldEditor(document.getElementById('f'));
  const row = (field) => document.querySelector(`.field-row[data-field="${field}"]`);
  const q = (field, sel) => row(field).querySelector(sel);
  const click = (field, sel) => q(field, sel).dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  return { dom, document, q, click, calls };
}

test('edit shows the control and hides the display', () => {
  const { q, click } = setup();
  click('title', '.field-edit-trigger');
  assert.equal(q('title', '.field-input').hidden, false);
  assert.equal(q('title', '.field-display').hidden, true);
  assert.equal(q('title', '.field-accept-trigger').hidden, false);
});

test('accept shows the new value and saves it to the session', () => {
  const { q, click, calls } = setup();
  click('notes', '.field-edit-trigger');
  q('notes', '.field-input').value = 'New text';
  click('notes', '.field-accept-trigger');
  assert.equal(q('notes', '.field-display').textContent, 'Notes: New text');
  assert.equal(q('notes', '.field-input').hidden, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/s/fields');
  assert.deepEqual(JSON.parse(calls[0].init.body), { notes: 'New text' });
});

test('cancel restores the original value and saves nothing', () => {
  const { q, click, calls } = setup();
  click('title', '.field-edit-trigger');
  q('title', '.field-input').value = 'Changed';
  click('title', '.field-cancel-trigger');
  assert.equal(q('title', '.field-input').value, 'Rusthaven');
  assert.equal(q('title', '.field-display').hidden, false);
  assert.equal(calls.length, 0);
});

test('Enter commits a line field and does not submit the form', () => {
  const { dom, q, click, calls } = setup();
  click('title', '.field-edit-trigger');
  q('title', '.field-input').value = 'Renamed';
  const event = new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
  q('title', '.field-input').dispatchEvent(event);
  assert.equal(event.defaultPrevented, true);
  assert.equal(q('title', '.field-display').textContent, 'Renamed');
  assert.equal(calls.length, 1);
});

test('Enter in a block field does not commit', () => {
  const { dom, q, click, calls } = setup();
  click('notes', '.field-edit-trigger');
  q('notes', '.field-input').dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  assert.equal(q('notes', '.field-input').hidden, false);
  assert.equal(calls.length, 0);
});

test('leaving a line field cancels it after a short delay', async () => {
  const { dom, q, click } = setup();
  click('title', '.field-edit-trigger');
  q('title', '.field-input').value = 'Abandoned';
  q('title', '.field-input').dispatchEvent(new dom.window.Event('blur'));
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(q('title', '.field-input').value, 'Rusthaven');
  assert.equal(q('title', '.field-input').hidden, true);
});

const settle = () => new Promise((r) => setTimeout(r, 0));

test('Escape cancels either kind of field and focuses the edit trigger', () => {
  const { dom, document, q, click } = setup();
  for (const field of ['title', 'notes']) {
    click(field, '.field-edit-trigger');
    q(field, '.field-input').value = 'Changed';
    q(field, '.field-input').dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    assert.equal(q(field, '.field-input').hidden, true);
    assert.notEqual(q(field, '.field-input').value, 'Changed');
    assert.equal(document.activeElement, q(field, '.field-edit-trigger'));
  }
});

test('moving focus to the Accept button of the same row does not cancel the edit', async () => {
  const { dom, q, click } = setup();
  click('title', '.field-edit-trigger');
  q('title', '.field-input').value = 'Kept';
  q('title', '.field-input').dispatchEvent(
    new dom.window.FocusEvent('blur', { relatedTarget: q('title', '.field-accept-trigger') }),
  );
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(q('title', '.field-input').hidden, false);
  assert.equal(q('title', '.field-input').value, 'Kept');
});

test('a commit returns focus to the edit trigger', () => {
  const { document, q, click } = setup();
  click('notes', '.field-edit-trigger');
  click('notes', '.field-accept-trigger');
  assert.equal(document.activeElement, q('notes', '.field-edit-trigger'));
});

test('save state follows the newest answer: saved, failed on a refusal, failed on a network error', async () => {
  const ok = setup();
  ok.click('title', '.field-edit-trigger');
  ok.click('title', '.field-accept-trigger');
  await settle();
  assert.equal(ok.document.getElementById('f').dataset.saveState, 'saved');

  const refused = setup(() => Promise.resolve({ ok: false }));
  refused.click('title', '.field-edit-trigger');
  refused.click('title', '.field-accept-trigger');
  await settle();
  assert.equal(refused.document.getElementById('f').dataset.saveState, 'failed');

  const offline = setup(() => Promise.reject(new Error('offline')));
  offline.click('title', '.field-edit-trigger');
  offline.click('title', '.field-accept-trigger');
  await settle();
  assert.equal(offline.document.getElementById('f').dataset.saveState, 'failed');
  assert.equal(offline.q('title', '.field-display').textContent, 'Rusthaven');
});

test('a commit keeps the label, and an empty value shows the placeholder with its class', () => {
  const { q, click } = setup();
  click('notes', '.field-edit-trigger');
  q('notes', '.field-input').value = 'Some notes';
  click('notes', '.field-accept-trigger');
  assert.equal(q('notes', '.field-display').innerHTML, '<strong>Notes:</strong> Some notes');
  assert.equal(q('notes', '.field-display').classList.contains('empty'), false);
  click('notes', '.field-edit-trigger');
  q('notes', '.field-input').value = '  ';
  click('notes', '.field-accept-trigger');
  assert.equal(q('notes', '.field-display').textContent, 'No notes yet.');
  assert.equal(q('notes', '.field-display').classList.contains('empty'), true);
});

test('a row missing its control fails the init and marks the root failed', () => {
  const dom = new JSDOM('<form data-field-editor data-session-fields-url="/s"><div class="field-row" data-field="x"></div></form>');
  const errors = [];
  safeInit('[data-field-editor]', (root) => initFieldEditor(root), dom.window.document, { error: (...a) => errors.push(a) });
  assert.equal(dom.window.document.querySelector('form').dataset.scriptState, 'failed');
  assert.equal(errors.length, 1);
});

test('leaving the row cancels without pulling focus back from the control the user chose', async () => {
  const { dom, document, q, click } = setup();
  click('title', '.field-edit-trigger');
  q('title', '.field-input').value = 'Abandoned';
  const other = q('notes', '.field-edit-trigger');
  other.focus();
  q('title', '.field-input').dispatchEvent(new dom.window.FocusEvent('blur', { relatedTarget: other }));
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(q('title', '.field-input').hidden, true);
  assert.equal(q('title', '.field-input').value, 'Rusthaven');
  assert.equal(document.activeElement, other);
});
