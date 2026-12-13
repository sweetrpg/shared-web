import { removeLabel } from './labels.js';
import { safeInit } from './safe-init.js';

const MAX_RESULTS = 8;

/**
 * Free-text tag picker. A query with no exact match offers itself as a new tag. Every change
 * posts the full tag-name list as `{tags: [...]}` to `data-session-fields-url` and mirrors it
 * into the optional `[data-tags-input]` (comma-joined) so a plain form submit carries the same
 * state. When `data-can-add-tag` is `true`, a tag the vocabulary did not know is also posted to
 * `data-vocabulary-url` so other editors see it (best effort).
 *
 * Chips are cloned from `<template data-chip-template>`; text comes from `data-label-*`.
 * State is exposed as `data-save-state` on the root (`saved` | `failed`; absent before the
 * first change).
 */
export function initTagsPicker(field, fetchFn, doc = field.ownerDocument) {
  const sessionURL = field.dataset.sessionFieldsUrl;
  if (!sessionURL) throw new Error('data-session-fields-url is required');
  const vocabularyURL = field.dataset.vocabularyUrl;
  const canAddTag = field.dataset.canAddTag === 'true';
  const chipList = field.querySelector('[data-chip-list]');
  const addTrigger = field.querySelector('.chip-add-trigger');
  const pickerRow = field.querySelector('.tag-picker');
  const input = field.querySelector('.picker-filter');
  const results = field.querySelector('.picker-results');
  const cancelBtn = field.querySelector('.tag-picker-cancel');
  const chipTemplate = field.querySelector('template[data-chip-template]');
  const hiddenInput = field.querySelector('[data-tags-input]');
  if (!chipList || !addTrigger || !pickerRow || !input || !results || !cancelBtn || !chipTemplate) {
    throw new Error('tags picker markup is incomplete');
  }
  const options = JSON.parse(field.querySelector('.picker-options')?.textContent || '[]');
  const knownOptions = new Set(options);
  let latest = 0;

  const names = () => [...chipList.querySelectorAll('.chip')].map((chip) => chip.dataset.name);
  const syncHiddenInput = () => {
    if (hiddenInput) hiddenInput.value = names().join(',');
  };

  async function sync() {
    syncHiddenInput();
    const id = ++latest;
    let state = 'failed';
    try {
      const res = await fetchFn(sessionURL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tags: names() }),
        credentials: 'include',
      });
      if (res.ok) state = 'saved';
    } catch {
      // state stays 'failed'
    }
    if (id === latest) field.dataset.saveState = state;
  }

  function bindChip(chip) {
    chip.querySelector('.chip-remove').addEventListener('click', (event) => {
      event.stopPropagation();
      chip.remove();
      sync();
    });
  }

  function addChip(name) {
    const chip = chipTemplate.content.firstElementChild.cloneNode(true);
    chip.dataset.name = name;
    chip.querySelector('.chip-label').textContent = name;
    const removeBtn = chip.querySelector('.chip-remove');
    const label = removeLabel(field, name);
    removeBtn.title = label;
    removeBtn.setAttribute('aria-label', label);
    bindChip(chip);
    chipList.insertBefore(chip, addTrigger);
    if (!options.includes(name)) options.push(name);
    sync();
  }

  function growVocabulary(name) {
    if (!canAddTag || !vocabularyURL || knownOptions.has(name)) return;
    knownOptions.add(name);
    fetchFn(vocabularyURL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value: name }),
      credentials: 'include',
    }).catch(() => {});
  }

  function closePicker() {
    pickerRow.hidden = true;
    addTrigger.hidden = false;
    input.value = '';
    results.hidden = true;
  }

  function commit(raw) {
    const typed = raw.trim();
    // Reuse the known spelling so "Horror" never creates a duplicate of "horror".
    const name = options.find((o) => o.toLowerCase() === typed.toLowerCase()) ?? typed;
    const taken = names().some((n) => n.toLowerCase() === name.toLowerCase());
    if (name && !taken) {
      addChip(name);
      growVocabulary(name);
    }
    closePicker();
  }

  function renderResults(query) {
    results.replaceChildren();
    const needle = query.toLowerCase();
    const selected = names().map((n) => n.toLowerCase());
    const matches = options
      .filter((o) => !selected.includes(o.toLowerCase()) && o.toLowerCase().includes(needle))
      .slice(0, MAX_RESULTS);
    for (const name of matches) {
      const item = doc.createElement('li');
      item.textContent = name;
      item.addEventListener('click', () => commit(name));
      results.appendChild(item);
    }
    if (query && !matches.some((m) => m.toLowerCase() === needle)) {
      const item = doc.createElement('li');
      item.textContent = `${field.dataset.labelAddPrefix ?? ''}${query}${field.dataset.labelAddSuffix ?? ''}`;
      item.addEventListener('click', () => commit(query));
      results.appendChild(item);
    }
    results.hidden = results.childElementCount === 0;
  }

  chipList.querySelectorAll('.chip').forEach(bindChip);
  syncHiddenInput();

  addTrigger.addEventListener('click', () => {
    addTrigger.hidden = true;
    pickerRow.hidden = false;
    input.focus();
    renderResults(input.value.trim());
  });
  cancelBtn.addEventListener('click', closePicker);
  input.addEventListener('input', () => renderResults(input.value.trim()));
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commit(input.value);
    }
  });
}

if (typeof document !== 'undefined') {
  safeInit('[data-tags-picker]', (root) => initTagsPicker(root, fetch.bind(window)));
}
