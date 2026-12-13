import { removeLabel } from './labels.js';
import { safeInit } from './safe-init.js';

const MAX_RESULTS = 8;
const CLOSE_DELAY_MS = 150;

/**
 * Type-to-filter picker that links existing entities (system, publisher, studio, license) to the
 * caller's edit session. It filters the option list embedded in the page and has no way to add a
 * name that matches no option, except the "Create new" row when the server allows it. Every
 * add, remove, or swap posts the full resulting id list to the session (full replace).
 *
 * Chips are cloned from the root's `<template data-chip-template>` so all markup and text stay
 * with the frontend. State is exposed as `data-save-state` on the root (`saved` | `failed`;
 * absent before the first change).
 */
export function initEntityPicker(field, fetchFn, doc = field.ownerDocument) {
  const sessionURL = field.dataset.sessionUrl;
  const fieldKey = field.dataset.fieldKey;
  if (!sessionURL || !fieldKey) throw new Error('data-session-url and data-field-key are required');
  const chipList = field.querySelector('[data-chip-list]');
  const addTrigger = field.querySelector('.chip-add-trigger');
  const pickerRow = field.querySelector('.tag-picker');
  const input = field.querySelector('.picker-filter');
  const results = field.querySelector('.picker-results');
  const cancelBtn = field.querySelector('.tag-picker-cancel');
  const chipTemplate = field.querySelector('template[data-chip-template]');
  const optionsScript = field.querySelector('.picker-options');
  if (!chipList || !addTrigger || !pickerRow || !input || !results || !cancelBtn || !chipTemplate) {
    throw new Error('entity picker markup is incomplete');
  }
  const options = JSON.parse(optionsScript?.textContent || '[]');
  const canCreate = field.dataset.canCreate === 'true';

  let editingChip = null;
  let currentMatches = [];
  let latest = 0;

  const chips = () => [...chipList.querySelectorAll('.chip')];

  async function autosave() {
    const id = ++latest;
    let state = 'failed';
    try {
      const res = await fetchFn(sessionURL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [fieldKey]: chips().map((chip) => chip.dataset.id) }),
        credentials: 'include',
      });
      if (res.ok) state = 'saved';
    } catch {
      // state stays 'failed'
    }
    if (id === latest) field.dataset.saveState = state;
  }

  function fillChip(chip, option) {
    chip.dataset.id = option.id;
    chip.dataset.name = option.name;
    chip.querySelector('.chip-label').textContent = option.name;
    const removeBtn = chip.querySelector('.chip-remove');
    if (removeBtn) {
      const label = removeLabel(field, option.name);
      removeBtn.title = label;
      removeBtn.setAttribute('aria-label', label);
    }
  }

  function bindChip(chip) {
    chip.querySelector('.chip-label').addEventListener('click', () => openPicker(chip));
    chip.querySelector('.chip-remove').addEventListener('click', (event) => {
      event.stopPropagation();
      // Removing the chip an open picker is editing would leave that picker committing into a
      // detached node, so the choice would never be added or posted.
      if (chip === editingChip) closePicker();
      chip.remove();
      autosave();
    });
  }

  function addChip(option) {
    const chip = chipTemplate.content.firstElementChild.cloneNode(true);
    fillChip(chip, option);
    bindChip(chip);
    chipList.insertBefore(chip, addTrigger);
  }

  chips().forEach(bindChip);

  function openPicker(chip) {
    editingChip = chip ?? null;
    addTrigger.hidden = true;
    pickerRow.hidden = false;
    input.value = editingChip ? editingChip.dataset.name : '';
    input.focus();
    input.select();
    renderResults(input.value.trim());
  }

  function closePicker() {
    editingChip = null;
    pickerRow.hidden = true;
    addTrigger.hidden = false;
    input.value = '';
    results.hidden = true;
  }

  function commit(option) {
    if (editingChip) fillChip(editingChip, option);
    else addChip(option);
    autosave();
    closePicker();
  }

  function renderResults(query) {
    results.replaceChildren();
    currentMatches = [];
    if (!query) {
      results.hidden = true;
      return;
    }
    const selected = chips()
      .filter((chip) => chip !== editingChip)
      .map((chip) => chip.dataset.id);
    const needle = query.toLowerCase();
    currentMatches = options
      .filter((o) => !selected.includes(o.id) && o.name.toLowerCase().includes(needle))
      .slice(0, MAX_RESULTS);
    if (currentMatches.length === 0 && !canCreate) {
      results.hidden = true;
      return;
    }
    for (const option of currentMatches) {
      const item = doc.createElement('li');
      item.textContent = option.name;
      item.addEventListener('click', () => commit(option));
      results.appendChild(item);
    }
    if (currentMatches.length === 0) {
      const createItem = doc.createElement('li');
      createItem.className = 'picker-create-new';
      createItem.textContent = field.dataset.createLabel ?? '';
      createItem.addEventListener('click', () => {
        doc.dispatchEvent(
          new doc.defaultView.CustomEvent('show-entity-create', {
            detail: { entityType: field.dataset.entityType },
          }),
        );
      });
      results.appendChild(createItem);
    }
    results.hidden = false;
  }

  addTrigger.addEventListener('click', () => openPicker(null));
  cancelBtn.addEventListener('click', closePicker);
  input.addEventListener('input', () => renderResults(input.value.trim()));
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (currentMatches.length === 1) commit(currentMatches[0]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closePicker();
    }
  });
  // Deferred so a click on a result lands before the list disappears.
  input.addEventListener('blur', () => setTimeout(() => (results.hidden = true), CLOSE_DELAY_MS));

  // The create popup reports the new entity on `document`; select it like an existing option.
  doc.addEventListener('entity-created', (event) => {
    if (event.detail.entityType !== field.dataset.entityType) return;
    const option = { id: event.detail.id, name: event.detail.name };
    options.push(option);
    commit(option);
  });
}

if (typeof document !== 'undefined') {
  safeInit('[data-entity-picker]', (root) => initEntityPicker(root, fetch.bind(window)));
}
