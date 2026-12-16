import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { initCreditsDialog } from '../../src/static/js/catalog/credits-dialog.js';

const html = `<div id="f" data-credits-dialog data-session-url="/c/volumes/new/edit/session/credits"
  data-vocabulary-url="/c/volumes/new/edit/vocabulary/contribution-type" data-can-create="true"
  data-create-label="Create new" data-label-add-many="Add {n} people" data-label-update="Update"
  data-label-remove-prefix="Remove" data-err-save="Not saved" data-err-duplicate="Already credited" data-err-add-type="No type"
  data-text-separator=" - ">
  <div data-chip-list>
    <span class="chip" data-person-id="p1" data-person-name="Ann" data-contribution-type="Author"><span class="chip-label">Ann - Author</span><button type="button" class="chip-remove"></button></span>
    <button type="button" data-credits="open">+</button>
  </div>
  <template data-credit-chip-template><span class="chip"><span class="chip-label"></span><button type="button" class="chip-remove"></button></span></template>
  <template data-pending-chip-template><span class="chip"><span class="chip-label"></span><button type="button" class="chip-remove"></button></span></template>
  <script type="application/json" data-credits="person-options">[{"id":"p1","name":"Ann"},{"id":"p2","name":"Bob"},{"id":"p3","name":"Bobbie"}]</script>
  <script type="application/json" data-credits="type-options">["Author","Artist"]</script>
  <div data-credits="dialog" hidden>
    <button type="button" data-credits="cancel"></button>
    <select data-credits="type-select"><option value="">Select a type</option></select>
    <input data-credits="person-filter"><ul data-credits="person-results" hidden></ul>
    <button type="button" data-credits="confirm" title="Add contributor" disabled></button>
    <div data-credits="pending"></div><p data-credits="save-error" hidden></p>
    <input data-credits="new-type"><button type="button" data-credits="add-type"></button>
    <p data-credits="add-type-error" hidden></p>
  </div>
</div>`;

function setup(fetchFn) {
  const dom = new JSDOM(html);
  const { document, Event } = dom.window;
  const field = document.getElementById('f');
  initCreditsDialog(field, fetchFn);
  const q = (hook) => field.querySelector(`[data-credits="${hook}"]`);
  const click = (el) => el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  const type = (value) => {
    q('person-filter').value = value;
    q('person-filter').dispatchEvent(new Event('input', { bubbles: true }));
  };
  const pickRole = (value) => {
    q('type-select').value = value;
    q('type-select').dispatchEvent(new Event('change', { bubbles: true }));
  };
  const flush = () => new Promise((r) => setTimeout(r, 0));
  const chips = () =>
    [...field.querySelectorAll('[data-chip-list] .chip')].map(
      (c) => `${c.dataset.personId}:${c.dataset.contributionType}`,
    );
  return { field, q, click, type, pickRole, flush, chips, window: dom.window };
}

const ok = async () => ({ ok: true });

test('staging two people for one role adds both chips and posts the full list once', async () => {
  const calls = [];
  const { field, q, click, type, pickRole, flush, chips } = setup(async (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body) });
    return { ok: true };
  });
  click(q('open'));
  assert.equal(q('dialog').hidden, false);
  pickRole('Artist');
  type('bob');
  click(q('person-results').querySelectorAll('li')[0]);
  type('ann');
  click(q('person-results').querySelector('li'));
  assert.equal(q('confirm').title, 'Add 2 people');
  click(q('confirm'));
  await flush();
  assert.deepEqual(chips(), ['p1:Author', 'p2:Artist', 'p1:Artist']);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/c/volumes/new/edit/session/credits');
  assert.deepEqual(calls[0].body.credits.map((c) => c.contributionType), ['Author', 'Artist', 'Artist']);
  assert.equal(q('dialog').hidden, true);
  assert.equal(field.dataset.saveState, 'saved');
  assert.equal(field.querySelectorAll('.chip-label')[1].textContent, 'Bob - Artist');
});

test('a rejected save removes the new chips and shows the save error', async () => {
  const { q, click, type, pickRole, flush, chips } = setup(async () => ({ ok: false }));
  click(q('open'));
  pickRole('Artist');
  type('bob');
  click(q('person-results').querySelector('li'));
  click(q('confirm'));
  await flush();
  assert.deepEqual(chips(), ['p1:Author']);
  assert.equal(q('save-error').textContent, 'Not saved');
  assert.equal(q('save-error').hidden, false);
  assert.equal(q('dialog').hidden, false);
});

test('a person already holding the role is not added again', async () => {
  let called = false;
  const { q, click, type, pickRole, flush, chips } = setup(async () => {
    called = true;
    return { ok: true };
  });
  click(q('open'));
  pickRole('Author');
  type('ann');
  click(q('person-results').querySelector('li'));
  click(q('confirm'));
  await flush();
  assert.deepEqual(chips(), ['p1:Author']);
  assert.equal(called, false);
  assert.equal(q('dialog').hidden, true);
});

test('editing a chip changes its role, and a rejected save restores it', async () => {
  const { field, q, click, pickRole, flush, chips } = setup(async () => ({ ok: false }));
  click(field.querySelector('.chip-label'));
  assert.equal(q('type-select').value, 'Author');
  assert.equal(q('confirm').title, 'Update');
  pickRole('Artist');
  click(q('confirm'));
  await flush();
  assert.deepEqual(chips(), ['p1:Author']);
  assert.equal(field.querySelector('.chip-label').textContent, 'Ann - Author');
});

test('removing a chip posts the shorter list, and a rejected save puts it back', async () => {
  const bodies = [];
  const { field, q, click, flush, chips } = setup(async (url, opts) => {
    bodies.push(JSON.parse(opts.body));
    return { ok: bodies.length > 1 };
  });
  click(field.querySelector('.chip-remove'));
  await flush();
  assert.deepEqual(bodies[0], { credits: [] });
  assert.deepEqual(chips(), ['p1:Author']);
  assert.equal(q('save-error').hidden, false);
});

test('confirm stays disabled until a person and a role are chosen', () => {
  const { q, click, type, pickRole } = setup(ok);
  click(q('open'));
  assert.equal(q('confirm').disabled, true);
  pickRole('Artist');
  assert.equal(q('confirm').disabled, true);
  type('bob');
  click(q('person-results').querySelector('li'));
  assert.equal(q('confirm').disabled, false);
});

test('no match with create permission offers Create new and raises the popup event', () => {
  const { field, q, click, type, window } = setup(ok);
  let detail;
  field.ownerDocument.addEventListener('show-entity-create', (e) => (detail = e.detail));
  click(q('open'));
  type('zzz');
  const row = q('person-results').querySelector('.picker-create-new');
  assert.equal(row.textContent, 'Create new');
  click(row);
  assert.deepEqual(detail, { entityType: 'person' });
  assert.ok(window);
});

test('a new contribution type is posted and selected', async () => {
  const calls = [];
  const { q, click, flush } = setup(async (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body) });
    return { ok: true, json: async () => ({ values: ['Author', 'Artist', 'Editor'] }) };
  });
  click(q('open'));
  q('new-type').value = 'Editor';
  click(q('add-type'));
  await flush();
  assert.deepEqual(calls[0].body, { value: 'Editor' });
  assert.equal(q('type-select').value, 'Editor');
  assert.equal(q('type-select').querySelector('option').value, '');
});

test('a rejected contribution type shows the add-type error', async () => {
  const { q, click, flush } = setup(async () => ({ ok: false }));
  click(q('open'));
  q('new-type').value = 'Editor';
  click(q('add-type'));
  await flush();
  assert.equal(q('add-type-error').textContent, 'No type');
  assert.equal(q('add-type-error').hidden, false);
});

const key = (window, el, k) =>
  el.dispatchEvent(new window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

test('Enter in the person filter picks the single match and does not confirm', async () => {
  const list = [];
  const { q, click, type, pickRole, flush, chips, window } = setup(async (url, opts = {}) => {
    list.push({ url, method: opts.method });
    return { ok: true, status: 200 };
  });
  click(q('open'));
  pickRole('Artist');
  type('bobb');
  key(window, q('person-filter'), 'Enter');
  await flush();
  assert.equal(q('pending').querySelectorAll('.chip').length, 1);
  assert.equal(q('dialog').hidden, false);
  assert.deepEqual(chips(), ['p1:Author']);
  assert.equal(list.length, 0);
});

test('Enter in the new-type input adds the type and does not confirm', async () => {
  const urls = [];
  const { q, click, flush, chips, window } = setup(async (url) => {
    urls.push(url);
    return { ok: true, json: async () => ({ values: ['Author', 'Artist', 'Editor'] }) };
  });
  click(q('open'));
  q('new-type').value = 'Editor';
  key(window, q('new-type'), 'Enter');
  await flush();
  assert.deepEqual(urls, ['/c/volumes/new/edit/vocabulary/contribution-type']);
  assert.equal(q('type-select').value, 'Editor');
  assert.deepEqual(chips(), ['p1:Author']);
  assert.equal(q('dialog').hidden, false);
});

async function withTwoCredits() {
  const list = [];
  const resolvers = [];
  let hold = false;
  const fn = async (url, opts = {}) => {
    list.push({ url, method: opts.method, body: opts.body });
    if (hold && url.includes('/session/')) return new Promise((resolve) => resolvers.push(resolve));
    return { ok: true, status: 200 };
  };
  const t = setup(fn);
  t.click(t.q('open'));
  t.pickRole('Artist');
  t.type('bob');
  t.click(t.q('person-results').querySelectorAll('li')[0]);
  t.click(t.q('confirm'));
  await t.flush();
  assert.deepEqual(t.chips(), ['p1:Author', 'p2:Artist']);
  return { ...t, list, resolvers, hold: () => (hold = true) };
}

test('editing a chip into a person and role another chip holds is refused', async () => {
  const { field, q, click, pickRole, type, flush, chips, list } = await withTwoCredits();
  const before = list.length;
  click(field.querySelector('.chip-label'));
  pickRole('Artist');
  type('bob');
  click(q('person-results').querySelectorAll('li')[0]);
  click(q('confirm'));
  await flush();
  assert.deepEqual(chips(), ['p1:Author', 'p2:Artist']);
  assert.equal(list.length, before);
  assert.equal(q('save-error').textContent, 'Already credited');
  assert.equal(q('dialog').hidden, false);
});

test('overlapping removals roll back against each other in order', async () => {
  const { field, flush, chips, list, resolvers, hold, window } = await withTwoCredits();
  hold();
  const removes = [...field.querySelectorAll('.chip-remove')];
  removes[0].dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  removes[1].dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  await flush();
  assert.equal(resolvers.length, 1);
  assert.deepEqual(chips(), ['p2:Artist']);
  resolvers[0]({ ok: false, status: 500 });
  await flush();
  assert.equal(resolvers.length, 2);
  assert.deepEqual(JSON.parse(list.at(-1).body).credits.map((c) => c.personId), ['p1']);
  resolvers[1]({ ok: true, status: 200 });
  await flush();
  assert.deepEqual(chips(), ['p1:Author']);
});

test('an edit whose chip was removed by an earlier queued change just closes', async () => {
  const { field, q, click, pickRole, type, flush, chips, list, resolvers, hold, window } =
    await withTwoCredits();
  hold();
  const before = list.length;
  // Open the first chip for editing, then queue its removal ahead of the confirm.
  click(field.querySelector('.chip-label'));
  pickRole('Artist');
  type('bobb');
  click(q('person-results').querySelector('li'));
  field
    .querySelector('.chip-remove')
    .dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  click(q('confirm'));
  await flush();
  resolvers[0]({ ok: true, status: 200 });
  await flush();
  assert.deepEqual(chips(), ['p2:Artist']);
  assert.equal(list.length, before + 1);
  assert.equal(q('dialog').hidden, true);
});

test('a missing hook throws so safeInit marks the root failed', () => {
  const { document } = new JSDOM('<div id="f" data-credits-dialog data-session-url="/u"></div>').window;
  assert.throws(() => initCreditsDialog(document.getElementById('f'), ok), /hook missing/);
});
