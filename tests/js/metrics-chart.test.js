import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const source = readFileSync(
  new URL('../../src/static/js/admin/metrics-chart.js', import.meta.url),
  'utf8',
);

const history = [
  { date: '2026-12-15', total_users: 7, new_users: 0 },
  { date: '2026-12-16', total_users: 8, new_users: 1 },
];

const chart = (id, attrs = '') => `<div class="metrics-chart" data-user-history="${id}" ${attrs}>
  <canvas></canvas><p class="metrics-chart-empty" hidden>No history</p></div>`;

const block = (id, data = history) =>
  `<script type="application/json" id="${id}">${JSON.stringify(data)}</script>`;

/** Runs the script against `body` with a recording Chart stub; returns the chart configs. */
function run(body, { withChart = true } = {}) {
  const dom = new JSDOM(`<body>${body}</body>`, { runScripts: 'outside-only' });
  const configs = [];
  if (withChart) {
    dom.window.Chart = function Chart(canvas, config) {
      configs.push({ canvas, config });
    };
  }
  dom.window.eval(source);
  return { dom, configs };
}

// Values built inside the jsdom realm have its own Array prototype; compare plain copies.
const plain = (value) => JSON.parse(JSON.stringify(value));
const datasets = (config) => plain(config.config.data.datasets);
const labels = (configs) => configs.flatMap((c) => datasets(c).map((d) => d.label));

test('older markup with only data-label-total draws one labelled series, never a null one', () => {
  const { configs } = run(
    chart('h', 'data-label-total="Total users"') + block('h'),
  );
  assert.equal(configs.length, 1);
  assert.deepEqual(labels(configs), ['Total users']);
});

test('no dataset of any chart has a missing, null, or empty label', () => {
  const { configs } = run(
    chart('a', 'data-label-total="Total users"') +
      chart('b', 'data-series="new_users" data-label="New users"') +
      block('a') +
      block('b'),
  );
  const all = labels(configs);
  assert.ok(all.length > 0);
  for (const label of all) {
    assert.equal(typeof label, 'string');
    assert.notEqual(label.trim(), '');
  }
});

test('older markup with both labels draws both series', () => {
  const { configs } = run(
    chart('h', 'data-label-total="Total users" data-label-new="New users"') + block('h'),
  );
  assert.deepEqual(labels(configs), ['Total users', 'New users']);
  const [total, added] = datasets(configs[0]);
  assert.deepEqual(total.data, [7, 8]);
  assert.deepEqual(added.data, [0, 1]);
});

test('data-series charts each plot their own series from their own block', () => {
  const { configs } = run(
    chart('t', 'data-series="total_users" data-label="Total users"') +
      chart('n', 'data-series="new_users" data-label="New users"') +
      block('t') +
      block('n'),
  );
  assert.equal(configs.length, 2);
  assert.deepEqual(datasets(configs[0]).map((d) => [d.label, d.data]), [
    ['Total users', [7, 8]],
  ]);
  assert.deepEqual(datasets(configs[1]).map((d) => [d.label, d.data]), [
    ['New users', [0, 1]],
  ]);
});

test('a data-series chart with no label is not drawn and shows the empty note', () => {
  const { dom, configs } = run(chart('n', 'data-series="new_users"') + block('n'));
  assert.equal(configs.length, 0);
  assert.equal(dom.window.document.querySelector('canvas').hidden, true);
  assert.equal(dom.window.document.querySelector('.metrics-chart-empty').hidden, false);
});

test('a data-series chart with an unknown series is not drawn', () => {
  const { configs } = run(
    chart('n', 'data-series="active_users" data-label="Active"') + block('n'),
  );
  assert.equal(configs.length, 0);
});

test('older markup does not plot the total series into a second chart', () => {
  const { configs } = run(
    chart('a', 'data-label-total="Total users"') +
      chart('b', 'data-label-total="New users"') +
      block('a') +
      block('b'),
  );
  assert.equal(configs.length, 1);
  assert.deepEqual(labels(configs), ['Total users']);
});

test('an empty history hides the canvas and shows the empty note', () => {
  const { dom, configs } = run(
    chart('h', 'data-label-total="Total users"') + block('h', []),
  );
  assert.equal(configs.length, 0);
  assert.equal(dom.window.document.querySelector('canvas').hidden, true);
  assert.equal(dom.window.document.querySelector('.metrics-chart-empty').hidden, false);
});

test('without Chart.js the empty note is shown and nothing throws', () => {
  const { dom } = run(chart('h', 'data-label-total="Total users"') + block('h'), {
    withChart: false,
  });
  assert.equal(dom.window.document.querySelector('.metrics-chart-empty').hidden, false);
});
