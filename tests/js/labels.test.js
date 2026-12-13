import { test } from 'node:test';
import assert from 'node:assert/strict';
import { removeLabel } from '../../src/static/js/catalog/labels.js';

const root = (prefix) => ({ dataset: prefix === undefined ? {} : { labelRemovePrefix: prefix } });

test('joins prefix and name with one space whether or not the prefix ends in a space', () => {
  assert.equal(removeLabel(root('Remove'), 'Ann'), 'Remove Ann');
  assert.equal(removeLabel(root('Remove '), 'Ann'), 'Remove Ann');
  assert.equal(removeLabel(root('Remove  '), 'Ann'), 'Remove Ann');
});

test('a missing or empty prefix gives just the name', () => {
  assert.equal(removeLabel(root(undefined), 'Ann'), 'Ann');
  assert.equal(removeLabel(root(''), 'Ann'), 'Ann');
});
