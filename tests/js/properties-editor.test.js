import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import {
  humanizePropertyKey,
  initPropertiesEditor,
  normalizePropertyKey,
} from '../../src/static/js/catalog/properties-editor.js';

const html = `<div id="f" data-properties-editor data-session-url="/c/volumes/new/edit/session/properties"
  data-vocabulary-url="/c/volumes/new/edit/vocabulary/property-name" data-text-separator=": "
  data-label-remove-prefix="Remove " data-err-add-name="No name">
  <div data-chip-list>
    <span class="chip" data-name="page-count" data-value="64" data-kind="string">Page Count: 64<button type="button" class="chip-remove"></button></span>
  </div>
  <template data-chip-template><span class="chip"><span class="chip-label"></span><button type="button" class="chip-remove"></button></span></template>
  <script type="application/json" data-property="name-options">["page-count","hard-sf"]</script>
  <select data-property="name-select"><option value="">Select a property</option></select>
  <input data-property="value-input"><button type="button" data-property="add" disabled></button>
  <input data-property="new-name"><button type="button" data-property="add-name"></button>
  <p data-property="add-name-error" hidden></p>
</div>`;

function setup(fetchFn) {
  const dom = new JSDOM(html);
  const { document, Event } = dom.window;
  const field = document.getElementById('f');
  initPropertiesEditor(field, fetchFn);
  const q = (hook) => field.querySelector(`[data-property="${hook}"]`);
  const click = (el) => el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  const fill = (name, value) => {
    q('name-select').value = name;
    q('name-select').dispatchEvent(new Event('change', { bubbles: true }));
    q('value-input').value = value;
    q('value-input').dispatchEvent(new Event('input', { bubbles: true }));
  };
  const flush = () => new Promise((r) => setTimeout(r, 0));
  const chips = () =>
    [...field.querySelectorAll('[data-chip-list] .chip')].map((c) => `${c.dataset.name}=${c.dataset.value}`);
  return { field, q, click, fill, flush, chips };
}

test('key helpers humanize and normalize', () => {
  assert.equal(humanizePropertyKey('hard-sf'), 'Hard Sf');
  assert.equal(normalizePropertyKey('  Hard   SF '), 'hard-sf');
});

test('names render as humanized options after the placeholder', () => {
  const { q } = setup(async () => ({ ok: true }));
  const labels = [...q('name-select').options].map((o) => o.textContent);
  assert.deepEqual(labels, ['Select a property', 'Page Count', 'Hard Sf']);
});

test('add stays disabled until a name and a value are set', () => {
  const { q, fill } = setup(async () => ({ ok: true }));
  assert.equal(q('add').disabled, true);
  fill('hard-sf', '');
  assert.equal(q('add').disabled, true);
  fill('hard-sf', 'yes');
  assert.equal(q('add').disabled, false);
});

test('adding appends a chip, posts the full list, and resets the row', async () => {
  const calls = [];
  const { field, q, click, fill, flush, chips } = setup(async (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body) });
    return { ok: true };
  });
  fill('hard-sf', ' yes ');
  click(q('add'));
  await flush();
  assert.deepEqual(chips(), ['page-count=64', 'hard-sf=yes']);
  assert.equal(calls[0].url, '/c/volumes/new/edit/session/properties');
  assert.deepEqual(calls[0].body.properties[1], { name: 'hard-sf', value: 'yes', kind: 'string' });
  assert.equal(field.querySelectorAll('.chip-label')[0].textContent, 'Hard Sf: yes');
  assert.equal(q('name-select').value, '');
  assert.equal(q('add').disabled, true);
  assert.equal(field.dataset.saveState, 'saved');
  assert.equal(field.querySelectorAll('.chip-remove')[1].getAttribute('aria-label'), 'Remove Hard Sf');
});

test('the same name with a different value is allowed; the same pair is not', async () => {
  let posts = 0;
  const { q, click, fill, flush, chips } = setup(async () => {
    posts += 1;
    return { ok: true };
  });
  fill('page-count', '128');
  click(q('add'));
  fill('page-count', '128');
  click(q('add'));
  await flush();
  assert.deepEqual(chips(), ['page-count=64', 'page-count=128']);
  assert.equal(posts, 1);
});

test('removing a server-rendered chip posts the shorter list; a failed save reports failed', async () => {
  const bodies = [];
  const { field, click, flush, chips } = setup(async (url, opts) => {
    bodies.push(JSON.parse(opts.body));
    return { ok: false };
  });
  click(field.querySelector('.chip-remove'));
  await flush();
  assert.deepEqual(chips(), []);
  assert.deepEqual(bodies[0], { properties: [] });
  assert.equal(field.dataset.saveState, 'failed');
});

test('a new property name is normalized, posted, and selected', async () => {
  const calls = [];
  const { q, click, flush } = setup(async (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body) });
    return { ok: true, json: async () => ({ values: ['page-count', 'hard-sf', 'print-run'] }) };
  });
  q('new-name').value = 'Print  Run';
  click(q('add-name'));
  await flush();
  assert.deepEqual(calls[0].body, { value: 'print-run' });
  assert.equal(q('name-select').value, 'print-run');
  assert.equal(q('name-select').options[0].value, '');
});

test('a rejected property name shows the add-name error', async () => {
  const { q, click, flush } = setup(async () => ({ ok: false }));
  q('new-name').value = 'x';
  click(q('add-name'));
  await flush();
  assert.equal(q('add-name-error').textContent, 'No name');
  assert.equal(q('add-name-error').hidden, false);
});

test('a missing hook throws so safeInit marks the root failed', () => {
  const { document } = new JSDOM('<div id="f" data-properties-editor data-session-url="/u"></div>').window;
  assert.throws(() => initPropertiesEditor(document.getElementById('f'), async () => ({})), /hook missing/);
});
