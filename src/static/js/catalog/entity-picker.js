import { removeLabel } from './labels.js';
import { safeInit } from './safe-init.js';

const MAX_RESULTS = 8;
const CLOSE_DELAY_MS = 150;
let pickerCount = 0;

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
  // The rows of the open list, in order: each result and the "Create new" row.
  let rows = [];
  let active = -1;

  // Focus stays in the input; the list is a listbox the input points into with
  // aria-activedescendant (WAI-ARIA combobox pattern).
  if (!results.id) results.id = `picker-results-${++pickerCount}`;
  results.setAttribute('role', 'listbox');
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', results.id);
  input.setAttribute('aria-expanded', 'false');

  function setOpen(open) {
    results.hidden = !open;
    input.setAttribute('aria-expanded', String(open));
    if (!open) {
      setActive(-1);
      rows = [];
    }
  }

  function setActive(index) {
    active = index;
    rows.forEach((row, i) => row.el.setAttribute('aria-selected', String(i === index)));
    if (index >= 0) input.setAttribute('aria-activedescendant', rows[index].el.id);
    else input.removeAttribute('aria-activedescendant');
  }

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
    setOpen(false);
    // Leaving the picker with focus in its input would drop focus to the page.
    if (pickerRow.contains(doc.activeElement)) addTrigger.focus();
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
    rows = [];
    setActive(-1);
    if (!query) {
      setOpen(false);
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
      setOpen(false);
      return;
    }
    for (const option of currentMatches) {
      addRow(doc.createElement('li'), option.name, () => commit(option));
    }
    if (currentMatches.length === 0) {
      const createItem = doc.createElement('li');
      createItem.className = 'picker-create-new';
      addRow(createItem, field.dataset.createLabel ?? '', () => {
        setOpen(false);
        doc.dispatchEvent(
          new doc.defaultView.CustomEvent('show-entity-create', {
            detail: { entityType: field.dataset.entityType },
          }),
        );
      });
    }
    setOpen(true);
  }

  function addRow(item, label, activate) {
    item.id = `${results.id}-opt-${rows.length}`;
    item.setAttribute('role', 'option');
    item.setAttribute('aria-selected', 'false');
    item.textContent = label;
    item.addEventListener('click', activate);
    results.appendChild(item);
    rows.push({ el: item, activate });
  }

  addTrigger.addEventListener('click', () => openPicker(null));
  cancelBtn.addEventListener('click', closePicker);
  input.addEventListener('input', () => renderResults(input.value.trim()));
  input.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      // A closed list reopens on an arrow key when there is text to match (APG combobox).
      if (results.hidden && input.value.trim()) renderResults(input.value.trim());
      if (rows.length === 0) return;
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((active + step + rows.length + (active < 0 && step < 0 ? 1 : 0)) % rows.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (active >= 0) rows[active].activate();
      else if (currentMatches.length === 1) commit(currentMatches[0]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closePicker();
    }
  });
  // Deferred so a click on a result lands before the list disappears.
  input.addEventListener('blur', () => setTimeout(() => setOpen(false), CLOSE_DELAY_MS));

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
