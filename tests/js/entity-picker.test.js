import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { initEntityPicker } from '../../src/static/js/catalog/entity-picker.js';

const html = ({ canCreate = 'false' } = {}) => `<div id="f" data-entity-picker
  data-session-url="/catalog/volumes/new/edit/session/associations" data-field-key="publisherIds"
  data-entity-type="publisher" data-can-create="${canCreate}" data-create-label="Create new"
  data-label-remove-prefix="Remove ">
  <div data-chip-list>
    <span class="chip" data-id="p1" data-name="Alpha"><span class="chip-label">Alpha</span><button type="button" class="chip-remove"></button></span>
    <button type="button" class="chip-add-trigger">+</button>
  </div>
  <div class="tag-picker" hidden>
    <input class="picker-filter"><button type="button" class="tag-picker-cancel"></button>
    <ul class="picker-results" hidden></ul>
  </div>
  <template data-chip-template><span class="chip"><span class="chip-label"></span><button type="button" class="chip-remove"></button></span></template>
  <script type="application/json" class="picker-options">[{"id":"p1","name":"Alpha"},{"id":"p2","name":"Beta"},{"id":"p3","name":"Betamax"}]</script>
</div>`;

function setup(fetchFn, opts) {
  const dom = new JSDOM(html(opts));
  const { document, Event } = dom.window;
  const field = document.getElementById('f');
  initEntityPicker(field, fetchFn);
  const type = (value) => {
    const input = field.querySelector('.picker-filter');
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const click = (el) => el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  const flush = () => new Promise((r) => setTimeout(r, 0));
  return { document, field, type, click, flush, window: dom.window };
}

const ids = (field) => [...field.querySelectorAll('.chip')].map((c) => c.dataset.id);

test('typing lists matching options that are not already selected', () => {
  const { field, click, type } = setup(async () => ({ ok: true }));
  click(field.querySelector('.chip-add-trigger'));
  type('alp');
  assert.equal(field.querySelector('.picker-results').hidden, true);
  type('bet');
  const items = [...field.querySelectorAll('.picker-results li')].map((li) => li.textContent);
  assert.deepEqual(items, ['Beta', 'Betamax']);
});

test('choosing an option adds a chip and posts the full id list', async () => {
  const calls = [];
  const { field, click, type, flush } = setup(async (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body) });
    return { ok: true };
  });
  click(field.querySelector('.chip-add-trigger'));
  type('betam');
  click(field.querySelector('.picker-results li'));
  await flush();
  assert.deepEqual(ids(field), ['p1', 'p3']);
  assert.equal(calls[0].url, '/catalog/volumes/new/edit/session/associations');
  assert.deepEqual(calls[0].body, { publisherIds: ['p1', 'p3'] });
  assert.equal(field.dataset.saveState, 'saved');
  const remove = field.querySelector('.chip[data-id="p3"] .chip-remove');
  assert.equal(remove.title, 'Remove Betamax');
  assert.equal(remove.getAttribute('aria-label'), 'Remove Betamax');
});

test('removing a chip posts the shortened list', async () => {
  const calls = [];
  const { field, click, flush } = setup(async (url, opts) => {
    calls.push(JSON.parse(opts.body));
    return { ok: true };
  });
  click(field.querySelector('.chip-remove'));
  await flush();
  assert.deepEqual(calls[0], { publisherIds: [] });
});

test('a failed save sets data-save-state to failed', async () => {
  const { field, click, flush } = setup(async () => ({ ok: false }));
  click(field.querySelector('.chip-remove'));
  await flush();
  assert.equal(field.dataset.saveState, 'failed');
});

test('a slow earlier save does not overwrite the newest state', async () => {
  const resolvers = [];
  const { field, click, type, flush } = setup(
    () => new Promise((resolve) => resolvers.push(resolve)),
  );
  click(field.querySelector('.chip-remove'));
  click(field.querySelector('.chip-add-trigger'));
  type('beta');
  click(field.querySelector('.picker-results li'));
  resolvers[1]({ ok: true });
  await flush();
  resolvers[0]({ ok: false });
  await flush();
  assert.equal(field.dataset.saveState, 'saved');
});

test('clicking a chip swaps it in place for another option', async () => {
  const calls = [];
  const { field, click, type, flush } = setup(async (url, opts) => {
    calls.push(JSON.parse(opts.body));
    return { ok: true };
  });
  click(field.querySelector('.chip-label'));
  type('beta');
  click(field.querySelector('.picker-results li'));
  await flush();
  assert.deepEqual(ids(field), ['p2']);
  assert.deepEqual(calls[0], { publisherIds: ['p2'] });
});

test('removing the chip being edited closes the picker so the next choice adds a chip', async () => {
  const calls = [];
  const { field, click, type, flush } = setup(async (url, opts) => {
    calls.push(JSON.parse(opts.body));
    return { ok: true };
  });
  click(field.querySelector('.chip-label'));
  click(field.querySelector('.chip-remove'));
  assert.equal(field.querySelector('.tag-picker').hidden, true);
  click(field.querySelector('.chip-add-trigger'));
  type('beta');
  click(field.querySelector('.picker-results li'));
  await flush();
  assert.deepEqual(ids(field), ['p2']);
  assert.deepEqual(calls.at(-1), { publisherIds: ['p2'] });
});

test('no match without create permission shows no list', () => {
  const { field, click, type } = setup(async () => ({ ok: true }));
  click(field.querySelector('.chip-add-trigger'));
  type('zzz');
  assert.equal(field.querySelector('.picker-results').hidden, true);
});

test('no match with create permission offers Create new and raises the popup event', () => {
  const { document, field, click, type } = setup(async () => ({ ok: true }), { canCreate: 'true' });
  let detail;
  document.addEventListener('show-entity-create', (e) => (detail = e.detail));
  click(field.querySelector('.chip-add-trigger'));
  type('zzz');
  const row = field.querySelector('.picker-create-new');
  assert.equal(row.textContent, 'Create new');
  click(row);
  assert.deepEqual(detail, { entityType: 'publisher' });
});

test('an entity-created event for this type selects the new option', async () => {
  const { document, field, flush, window } = setup(async () => ({ ok: true }));
  document.dispatchEvent(
    new window.CustomEvent('entity-created', { detail: { entityType: 'studio', id: 's9', name: 'X' } }),
  );
  assert.deepEqual(ids(field), ['p1']);
  document.dispatchEvent(
    new window.CustomEvent('entity-created', {
      detail: { entityType: 'publisher', id: 'p9', name: 'Gamma' },
    }),
  );
  await flush();
  assert.deepEqual(ids(field), ['p1', 'p9']);
});

test('missing data-field-key throws so safeInit marks the root failed', () => {
  const { document } = new JSDOM('<div id="f" data-entity-picker data-session-url="/u"></div>').window;
  assert.throws(() => initEntityPicker(document.getElementById('f'), async () => ({})));
});
