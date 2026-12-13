import { removeLabel } from './labels.js';
import { safeInit } from './safe-init.js';

const HOOKS = ['name-select', 'value-input', 'add', 'name-options'];

/** `hard-sf` -> `Hard Sf`: reverses the lowercase, dash-separated form property keys are stored in. */
export function humanizePropertyKey(key) {
  return key
    .split('-')
    .map((word) => (word ? word.charAt(0).toUpperCase() + word.slice(1) : word))
    .join(' ');
}

/** `Hard  SF` -> `hard-sf`. */
export function normalizePropertyKey(raw) {
  return raw.trim().toLowerCase().split(/\s+/).filter(Boolean).join('-');
}

/**
 * Free-form property editor: pick a property name, type a value, add. A name may repeat but a
 * (name, value) pair may not. Every add or remove posts the full list as
 * `{properties: [{name, value, kind}]}` to `data-session-url`. When the optional `new-name`,
 * `add-name` and `add-name-error` hooks exist, a new name is posted to `data-vocabulary-url`
 * and selected.
 *
 * Elements are found inside the root by `data-property="<hook>"`; added chips are cloned from
 * `<template data-chip-template>` (with `.chip-label` and `.chip-remove`). Text comes from
 * `data-*`. State is exposed as `data-save-state` on the root (`saved` | `failed`; absent
 * before the first change).
 */
export function initPropertiesEditor(field, fetchFn, doc = field.ownerDocument) {
  const sessionURL = field.dataset.sessionUrl;
  if (!sessionURL) throw new Error('data-session-url is required');
  const el = {};
  for (const hook of HOOKS) {
    el[hook] = field.querySelector(`[data-property="${hook}"]`);
    if (!el[hook]) throw new Error(`properties editor hook missing: ${hook}`);
  }
  const newNameInput = field.querySelector('[data-property="new-name"]');
  const addNameBtn = field.querySelector('[data-property="add-name"]');
  const addNameError = field.querySelector('[data-property="add-name-error"]');
  const chipList = field.querySelector('[data-chip-list]');
  const chipTemplate = field.querySelector('template[data-chip-template]');
  if (!chipList || !chipTemplate) throw new Error('properties editor markup is incomplete');
  const separator = field.dataset.textSeparator ?? ' ';
  const placeholder = el['name-select'].querySelector('option[value=""]');
  let nameOptions = JSON.parse(el['name-options'].textContent || '[]');
  let latest = 0;

  function renderNameOptions() {
    const current = el['name-select'].value;
    el['name-select'].replaceChildren(...(placeholder ? [placeholder] : []));
    for (const name of nameOptions) {
      const option = doc.createElement('option');
      option.value = name;
      option.textContent = humanizePropertyKey(name);
      el['name-select'].appendChild(option);
    }
    el['name-select'].value = current;
  }
  renderNameOptions();

  const properties = () =>
    [...chipList.querySelectorAll('.chip')].map((chip) => ({
      name: chip.dataset.name,
      value: chip.dataset.value,
      kind: chip.dataset.kind,
    }));

  async function autosave() {
    const id = ++latest;
    let state = 'failed';
    try {
      const res = await fetchFn(sessionURL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ properties: properties() }),
        credentials: 'include',
      });
      if (res.ok) state = 'saved';
    } catch {
      // state stays 'failed'
    }
    if (id === latest) field.dataset.saveState = state;
  }

  function bindRemove(button) {
    button.addEventListener('click', () => {
      button.closest('.chip').remove();
      autosave();
    });
  }

  function addChip(name, value) {
    const chip = chipTemplate.content.firstElementChild.cloneNode(true);
    chip.dataset.name = name;
    chip.dataset.value = value;
    chip.dataset.kind = 'string';
    chip.querySelector('.chip-label').textContent =
      `${humanizePropertyKey(name)}${separator}${value}`;
    const remove = chip.querySelector('.chip-remove');
    const label = removeLabel(field, humanizePropertyKey(name));
    remove.title = label;
    remove.setAttribute('aria-label', label);
    bindRemove(remove);
    chipList.appendChild(chip);
  }

  chipList.querySelectorAll('.chip-remove').forEach(bindRemove);

  const updateAddEnabled = () => {
    el.add.disabled = !el['name-select'].value || !el['value-input'].value.trim();
  };
  el['name-select'].addEventListener('change', updateAddEnabled);
  el['value-input'].addEventListener('input', updateAddEnabled);

  el.add.addEventListener('click', () => {
    const name = el['name-select'].value;
    const value = el['value-input'].value.trim();
    if (!name || !value) return;
    const duplicate = properties().some((p) => p.name === name && p.value === value);
    if (!duplicate) {
      addChip(name, value);
      autosave();
    }
    el['name-select'].value = '';
    el['value-input'].value = '';
    updateAddEnabled();
  });

  if (addNameBtn && newNameInput && addNameError) {
    addNameBtn.addEventListener('click', async () => {
      const value = normalizePropertyKey(newNameInput.value);
      if (!value) return;
      addNameError.hidden = true;
      try {
        const res = await fetchFn(field.dataset.vocabularyUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ value }),
          credentials: 'include',
        });
        if (!res.ok) throw new Error('vocabulary rejected the value');
        const data = await res.json();
        nameOptions = data.values ?? nameOptions;
        renderNameOptions();
        el['name-select'].value = value;
        newNameInput.value = '';
        updateAddEnabled();
      } catch {
        addNameError.textContent = field.dataset.errAddName ?? '';
        addNameError.hidden = false;
      }
    });
  }
}

if (typeof document !== 'undefined') {
  safeInit('[data-properties-editor]', (root) => initPropertiesEditor(root, fetch.bind(window)));
}
