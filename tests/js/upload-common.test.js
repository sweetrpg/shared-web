import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  stagedName,
  uploadErrorKey,
  validateImage,
  withCount,
} from '../../src/static/js/catalog/upload-common.js';

test('upload statuses map to the error key that explains them', () => {
  assert.equal(uploadErrorKey(401), 'auth');
  assert.equal(uploadErrorKey(403), 'auth');
  assert.equal(uploadErrorKey(409), 'limit');
  assert.equal(uploadErrorKey(503), 'unavailable');
  assert.equal(uploadErrorKey(502), 'unavailable');
  assert.equal(uploadErrorKey(500), 'upload');
  assert.equal(uploadErrorKey(413), 'upload');
});

test('images must be png, jpeg or webp and within the size limit', () => {
  assert.equal(validateImage({ type: 'image/png', size: 10 }), null);
  assert.equal(validateImage({ type: 'image/gif', size: 10 }), 'type');
  assert.equal(validateImage({ type: 'image/webp', size: 6 * 1024 * 1024 }), 'size');
  assert.equal(validateImage({ type: 'image/webp', size: 100 }, 50), 'size');
});

test('a staged name is the owner and a number', () => {
  assert.equal(stagedName('auth0-abc', 42), 'auth0-abc-42');
});

test('withCount fills {n}', () => {
  assert.equal(withCount('At most {n} samples.', 5), 'At most 5 samples.');
  assert.equal(withCount(undefined, 5), '');
});
