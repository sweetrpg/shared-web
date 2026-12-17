import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { initConfirmDialog } from '../../src/static/js/catalog/confirm-dialog.js';

const html = `<div id="host" data-confirm-host>
  <form id="f"><button id="go" type="submit" data-confirm-dialog="dlg">Discard draft</button></form>
  <button id="plain" type="button">Other</button>
  <button id="late-holder" type="button"></button>
</div>
<dialog id="dlg"><p>Discard this draft?</p>
  <button id="yes" type="button" data-confirm-accept>Discard</button>
  <button id="no" type="button" data-confirm-cancel>Keep editing</button></dialog>`;

function setup() {
  const dom = new JSDOM(html);
  const { document } = dom.window;
  const dialog = document.getElementById('dlg');
  // jsdom has no modal dialog; model the parts the script uses.
  dialog.showModal = function () {
    this.setAttribute('open', '');
  };
  dialog.close = function (value) {
    this.returnValue = value;
    this.removeAttribute('open');
    this.dispatchEvent(new dom.window.Event('close'));
  };
  initConfirmDialog(document.getElementById('host'));
  let submits = 0;
  document.getElementById('f').addEventListener('submit', (e) => {
    e.preventDefault();
    submits += 1;
  });
  const click = (id) =>
    document.getElementById(id).dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
  return { dom, document, dialog, click, submits: () => submits };
}

test('clicking the control opens the dialog and does not act yet', () => {
  const { dialog, click, submits } = setup();
  click('go');
  assert.equal(dialog.hasAttribute('open'), true);
  assert.equal(submits(), 0);
});

test('Keep editing closes the dialog, does not act, and returns focus to the control', () => {
  const { document, dialog, click, submits } = setup();
  click('go');
  click('no');
  assert.equal(dialog.hasAttribute('open'), false);
  assert.equal(submits(), 0);
  assert.equal(document.activeElement.id, 'go');
});

test('Escape (a close with no value) returns focus and does not act', () => {
  const { document, dialog, click, submits } = setup();
  click('go');
  dialog.close('');
  assert.equal(submits(), 0);
  assert.equal(document.activeElement.id, 'go');
});

test('Discard closes the dialog and lets the original click through once', () => {
  const { dialog, click, submits } = setup();
  click('go');
  click('yes');
  assert.equal(dialog.hasAttribute('open'), false);
  assert.equal(submits(), 1);
});

test('after a confirmed action the control asks again the next time', () => {
  const { dialog, click, submits } = setup();
  click('go');
  click('yes');
  click('go');
  assert.equal(dialog.hasAttribute('open'), true);
  assert.equal(submits(), 1);
});

test('a close event arriving after an accept does not act a second time', () => {
  const { dialog, click, submits } = setup();
  click('go');
  click('yes');
  dialog.dispatchEvent(new dialog.ownerDocument.defaultView.Event('close'));
  assert.equal(submits(), 1);
});

test('a dialog closed without a close event does not leave a stale confirmation behind', () => {
  const { dialog, click, submits } = setup();
  click('go');
  dialog.removeAttribute('open');
  click('go');
  click('yes');
  assert.equal(submits(), 1);
});

test('the safe choice takes focus when the dialog opens', () => {
  const { document, click } = setup();
  click('go');
  assert.equal(document.activeElement.id, 'no');
});

test('other controls are untouched', () => {
  const { dialog, click } = setup();
  click('plain');
  assert.equal(dialog.hasAttribute('open'), false);
});

test('a control added later is covered, and one without dialog support acts at once', () => {
  const { dom, document, dialog, click, submits } = setup();
  const late = document.createElement('button');
  late.id = 'late';
  late.type = 'button';
  late.dataset.confirmDialog = 'dlg';
  document.getElementById('host').appendChild(late);
  click('late');
  assert.equal(dialog.hasAttribute('open'), true);
  dialog.close('');

  const plain = new JSDOM(html);
  const d = plain.window.document;
  initConfirmDialog(d.getElementById('host'));
  let acted = 0;
  d.getElementById('f').addEventListener('submit', (e) => {
    e.preventDefault();
    acted += 1;
  });
  d.getElementById('go').dispatchEvent(new plain.window.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.equal(acted, 1);
  assert.ok(dom && submits() === 0);
});
