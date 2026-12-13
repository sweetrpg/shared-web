import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { initTagsPicker } from '../../src/static/js/catalog/tags-picker.js';

const html = ({ canAdd = 'true' } = {}) => `<div id="f" data-tags-picker
  data-session-fields-url="/catalog/volumes/new/edit/session/fields"
  data-vocabulary-url="/catalog/volumes/new/edit/vocabulary/tag" data-can-add-tag="${canAdd}"
  data-label-add-prefix="Add &quot;" data-label-add-suffix="&quot;" data-label-remove-prefix="Remove ">
  <div data-chip-list>
    <span class="chip" data-name="fantasy"><span class="chip-label">fantasy</span><button type="button" class="chip-remove"></button></span>
    <button type="button" class="chip-add-trigger">+</button>
  </div>
  <div class="tag-picker" hidden>
    <input class="picker-filter"><button type="button" class="tag-picker-cancel"></button>
    <ul class="picker-results" hidden></ul>
  </div>
  <template data-chip-template><span class="chip"><span class="chip-label"></span><button type="button" class="chip-remove"></button></span></template>
  <input type="hidden" data-tags-input>
  <script type="application/json" class="picker-options">["fantasy","horror","hard sf"]</script>
</div>`;

function setup(fetchFn, opts) {
  const dom = new JSDOM(html(opts));
  const { document, Event, KeyboardEvent } = dom.window;
  const field = document.getElementById('f');
  initTagsPicker(field, fetchFn);
  const type = (value) => {
    const input = field.querySelector('.picker-filter');
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const click = (el) => el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  const enter = () =>
    field
      .querySelector('.picker-filter')
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  const flush = () => new Promise((r) => setTimeout(r, 0));
  return { field, type, click, enter, flush };
}

const names = (field) => [...field.querySelectorAll('.chip')].map((c) => c.dataset.name);

test('picking a known tag adds it and posts the full list', async () => {
  const calls = [];
  const { field, click, type, flush } = setup(async (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body) });
    return { ok: true };
  });
  click(field.querySelector('.chip-add-trigger'));
  type('hor');
  click(field.querySelector('.picker-results li'));
  await flush();
  assert.deepEqual(names(field), ['fantasy', 'horror']);
  assert.equal(calls[0].url, '/catalog/volumes/new/edit/session/fields');
  assert.deepEqual(calls[0].body, { tags: ['fantasy', 'horror'] });
  assert.equal(field.querySelector('[data-tags-input]').value, 'fantasy,horror');
  const remove = field.querySelectorAll('.chip-remove')[1];
  assert.equal(remove.title, 'Remove horror');
  assert.equal(remove.getAttribute('aria-label'), 'Remove horror');
  assert.equal(field.dataset.saveState, 'saved');
});

test('a query with no exact match offers an Add row from the label attributes', () => {
  const { field, click, type } = setup(async () => ({ ok: true }));
  click(field.querySelector('.chip-add-trigger'));
  type('hor');
  const rows = [...field.querySelectorAll('.picker-results li')].map((li) => li.textContent);
  assert.deepEqual(rows, ['horror', 'Add "hor"']);
});

test('Enter adds a new free-text tag and grows the vocabulary when allowed', async () => {
  const calls = [];
  const { field, click, type, enter, flush } = setup(async (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body) });
    return { ok: true };
  });
  click(field.querySelector('.chip-add-trigger'));
  type('cozy');
  enter();
  await flush();
  assert.deepEqual(names(field), ['fantasy', 'cozy']);
  const vocab = calls.find((c) => c.url.endsWith('/vocabulary/tag'));
  assert.deepEqual(vocab.body, { value: 'cozy' });
});

test('the vocabulary is not grown when the role cannot add tags', async () => {
  const urls = [];
  const { field, click, type, enter, flush } = setup(
    async (url) => {
      urls.push(url);
      return { ok: true };
    },
    { canAdd: 'false' },
  );
  click(field.querySelector('.chip-add-trigger'));
  type('cozy');
  enter();
  await flush();
  assert.deepEqual(urls, ['/catalog/volumes/new/edit/session/fields']);
});

test('a typed tag matching a known one in another case uses the known spelling', async () => {
  const calls = [];
  const { field, click, type, enter, flush } = setup(async (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body) });
    return { ok: true };
  });
  click(field.querySelector('.chip-add-trigger'));
  type('Horror');
  enter();
  await flush();
  assert.deepEqual(names(field), ['fantasy', 'horror']);
  assert.equal(calls.filter((c) => c.url.endsWith('/vocabulary/tag')).length, 0);
});

test('a tag already selected is not added twice, ignoring case', async () => {
  let called = false;
  const { field, click, type, enter, flush } = setup(async () => {
    called = true;
    return { ok: true };
  });
  click(field.querySelector('.chip-add-trigger'));
  type('Fantasy');
  enter();
  await flush();
  assert.deepEqual(names(field), ['fantasy']);
  assert.equal(called, false);
});

test('removing a chip posts the shortened list; a failed save reports failed', async () => {
  const { field, click, flush } = setup(async () => ({ ok: false }));
  click(field.querySelector('.chip-remove'));
  await flush();
  assert.deepEqual(names(field), []);
  assert.equal(field.dataset.saveState, 'failed');
});

test('a slow earlier save does not overwrite the newest state', async () => {
  const resolvers = [];
  const { field, click, type, enter, flush } = setup(
    () => new Promise((resolve) => resolvers.push(resolve)),
    { canAdd: 'false' },
  );
  click(field.querySelector('.chip-remove'));
  click(field.querySelector('.chip-add-trigger'));
  type('cozy');
  enter();
  resolvers[1]({ ok: true });
  await flush();
  resolvers[0]({ ok: false });
  await flush();
  assert.equal(field.dataset.saveState, 'saved');
});

test('a missing session URL throws so safeInit marks the root failed', () => {
  const { document } = new JSDOM('<div id="f" data-tags-picker></div>').window;
  assert.throws(() => initTagsPicker(document.getElementById('f'), async () => ({})));
});
