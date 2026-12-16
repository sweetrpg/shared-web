import { removeLabel } from './labels.js';
import { safeInit } from './safe-init.js';

const MAX_RESULTS = 8;
const BLUR_DELAY_MS = 150;
const HOOKS = [
  'open', 'dialog', 'person-filter', 'person-results', 'type-select', 'confirm', 'cancel',
  'pending', 'save-error', 'person-options', 'type-options',
];

/**
 * Contributor dialog: stages one or more existing people for a contribution type and posts the
 * full credit list as `{credits: [{personId, contributionType}]}` to `data-session-url`. A save
 * the session rejects is rolled back and reported in `data-credits="save-error"`, so no chip
 * looks saved when it is not.
 *
 * Elements are found inside the root by `data-credits="<hook>"`; chips come from
 * `<template data-credit-chip-template>` (the credit chips) and
 * `<template data-pending-chip-template>` (people staged in the dialog). Text comes from `data-*`.
 */
export function initCreditsDialog(field, fetchFn, doc = field.ownerDocument) {
  const sessionURL = field.dataset.sessionUrl;
  if (!sessionURL) throw new Error('data-session-url is required');
  const el = {};
  for (const hook of HOOKS) {
    el[hook] = field.querySelector(`[data-credits="${hook}"]`);
    if (!el[hook]) throw new Error(`credits dialog hook missing: ${hook}`);
  }
  const optional = (hook) => field.querySelector(`[data-credits="${hook}"]`);
  const newTypeInput = optional('new-type');
  const addTypeBtn = optional('add-type');
  const addTypeError = optional('add-type-error');
  const chipList = field.querySelector('[data-chip-list]');
  const creditTemplate = field.querySelector('template[data-credit-chip-template]');
  const pendingTemplate = field.querySelector('template[data-pending-chip-template]');
  if (!chipList || !creditTemplate || !pendingTemplate) {
    throw new Error('credits dialog markup is incomplete');
  }
  const canCreate = field.dataset.canCreate === 'true';
  const separator = field.dataset.textSeparator ?? ' ';

  const personOptions = JSON.parse(el['person-options'].textContent || '[]');
  let typeOptions = JSON.parse(el['type-options'].textContent || '[]');
  const placeholder = el['type-select'].querySelector('option[value=""]');
  const dialogTitle = el.confirm.title;

  let selectedPeople = [];
  let editingChip = null;
  let currentMatches = [];
  let latest = 0;
  // Chip changes run one at a time: each applies, saves, and rolls back against the list the
  // previous one settled on, so overlapping saves can't restore a chip the user removed since.
  let queue = Promise.resolve();
  const enqueue = (task) => {
    const run = queue.then(task);
    queue = run.catch(() => {});
    return run;
  };

  const chipLabel = (name, type) => `${name}${separator}${type}`;

  function renderTypeOptions() {
    const current = el['type-select'].value;
    el['type-select'].replaceChildren(...(placeholder ? [placeholder] : []));
    for (const type of typeOptions) {
      const option = doc.createElement('option');
      option.value = type;
      option.textContent = type;
      el['type-select'].appendChild(option);
    }
    el['type-select'].value = current;
  }
  renderTypeOptions();

  const credits = () =>
    [...chipList.querySelectorAll('.chip')].map((chip) => ({
      personId: chip.dataset.personId,
      contributionType: chip.dataset.contributionType,
    }));

  // Resolves true when the session accepted the list; callers roll back on false.
  async function autosave() {
    const id = ++latest;
    let ok = false;
    try {
      const res = await fetchFn(sessionURL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credits: credits() }),
        credentials: 'include',
      });
      ok = res.ok;
    } catch {
      // ok stays false
    }
    if (id === latest) field.dataset.saveState = ok ? 'saved' : 'failed';
    return ok;
  }

  function showSaveError(text = field.dataset.errSave) {
    el['save-error'].textContent = text ?? '';
    el['save-error'].hidden = false;
  }

  function bindChip(chip) {
    chip.querySelector('.chip-label').addEventListener('click', () => openDialog(chip));
    chip.querySelector('.chip-remove').addEventListener('click', (event) => {
      event.stopPropagation();
      enqueue(async () => {
        if (!chip.isConnected) return;
        const next = chip.nextSibling;
        chip.remove();
        if (await autosave()) return;
        chipList.insertBefore(chip, next);
        showSaveError();
        el.dialog.hidden = false;
      });
    });
  }

  function setChip(chip, personId, personName, type) {
    chip.dataset.personId = personId;
    chip.dataset.personName = personName;
    chip.dataset.contributionType = type;
    chip.querySelector('.chip-label').textContent = chipLabel(personName, type);
    const remove = chip.querySelector('.chip-remove');
    remove.title = removeLabel(field, personName);
    remove.setAttribute('aria-label', removeLabel(field, personName));
  }

  function addChip(personId, personName, type) {
    const chip = creditTemplate.content.firstElementChild.cloneNode(true);
    setChip(chip, personId, personName, type);
    bindChip(chip);
    chipList.insertBefore(chip, el.open);
    return chip;
  }

  chipList.querySelectorAll('.chip').forEach(bindChip);

  function renderPending() {
    el.pending.replaceChildren();
    for (const person of selectedPeople) {
      const chip = pendingTemplate.content.firstElementChild.cloneNode(true);
      chip.querySelector('.chip-label').textContent = person.name;
      const rm = chip.querySelector('.chip-remove');
      rm.title = removeLabel(field, person.name);
      rm.setAttribute('aria-label', removeLabel(field, person.name));
      rm.addEventListener('click', () => {
        selectedPeople = selectedPeople.filter((p) => p.id !== person.id);
        renderPending();
        updateConfirmEnabled();
      });
      el.pending.appendChild(chip);
    }
  }

  function updateConfirmEnabled() {
    el.confirm.disabled = selectedPeople.length === 0 || !el['type-select'].value;
    const many = selectedPeople.length > 1 && !editingChip;
    if (editingChip) el.confirm.title = field.dataset.labelUpdate ?? dialogTitle;
    else if (many) {
      el.confirm.title = (field.dataset.labelAddMany ?? dialogTitle).replace(
        '{n}',
        selectedPeople.length,
      );
    } else el.confirm.title = dialogTitle;
  }

  function resetDialog() {
    selectedPeople = [];
    renderPending();
    el['person-filter'].value = '';
    el['person-results'].hidden = true;
    el['type-select'].value = '';
    if (newTypeInput) newTypeInput.value = '';
    if (addTypeError) addTypeError.hidden = true;
    el['save-error'].hidden = true;
    updateConfirmEnabled();
  }

  function openDialog(chip) {
    editingChip = chip ?? null;
    resetDialog();
    if (editingChip) {
      selectedPeople = [
        { id: editingChip.dataset.personId, name: editingChip.dataset.personName },
      ];
      renderPending();
      const existing = editingChip.dataset.contributionType;
      // A stored type can predate the vocabulary; keep it selectable instead of going blank.
      if (existing && !typeOptions.includes(existing)) {
        const extra = doc.createElement('option');
        extra.value = existing;
        extra.textContent = existing;
        el['type-select'].appendChild(extra);
      }
      el['type-select'].value = existing;
    }
    updateConfirmEnabled();
    el.dialog.hidden = false;
    (editingChip ? el['person-filter'] : el['type-select']).focus();
  }

  function closeDialog() {
    el.dialog.hidden = true;
    editingChip = null;
  }

  function selectPerson(option) {
    if (editingChip) selectedPeople = [option];
    else if (!selectedPeople.some((p) => p.id === option.id)) selectedPeople.push(option);
    renderPending();
    el['person-filter'].value = '';
    el['person-results'].hidden = true;
    updateConfirmEnabled();
    el['person-filter'].focus();
  }

  function renderPersonResults(query) {
    el['person-results'].replaceChildren();
    currentMatches = [];
    if (!query) {
      el['person-results'].hidden = true;
      return;
    }
    const needle = query.toLowerCase();
    currentMatches = personOptions
      .filter((o) => o.name.toLowerCase().includes(needle))
      .slice(0, MAX_RESULTS);
    if (currentMatches.length === 0 && !canCreate) {
      el['person-results'].hidden = true;
      return;
    }
    for (const option of currentMatches) {
      const item = doc.createElement('li');
      item.textContent = option.name;
      item.addEventListener('click', () => selectPerson(option));
      el['person-results'].appendChild(item);
    }
    if (currentMatches.length === 0) {
      const createItem = doc.createElement('li');
      createItem.className = 'picker-create-new';
      createItem.textContent = field.dataset.createLabel ?? '';
      createItem.addEventListener('click', () => {
        doc.dispatchEvent(
          new doc.defaultView.CustomEvent('show-entity-create', {
            detail: { entityType: 'person' },
          }),
        );
      });
      el['person-results'].appendChild(createItem);
    }
    el['person-results'].hidden = false;
  }

  el.open.addEventListener('click', () => openDialog(null));
  el.cancel.addEventListener('click', closeDialog);
  el.dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (!el.confirm.disabled) el.confirm.click();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeDialog();
    }
  });

  // The create popup reports the new person on `document`; stage it like a clicked match.
  doc.addEventListener('entity-created', (event) => {
    if (event.detail.entityType !== 'person') return;
    const option = { id: event.detail.id, name: event.detail.name };
    personOptions.push(option);
    selectPerson(option);
  });

  el['person-filter'].addEventListener('input', () =>
    renderPersonResults(el['person-filter'].value.trim()),
  );
  el['person-filter'].addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      // Enter here picks the single match; it must not reach the dialog's Enter-to-confirm.
      event.preventDefault();
      event.stopPropagation();
      if (currentMatches.length === 1) selectPerson(currentMatches[0]);
    }
  });
  // Deferred so a click on a result lands first. Also stages an exact match the user typed and
  // tabbed away from, which would otherwise leave Add disabled on a filled-in field.
  el['person-filter'].addEventListener('blur', () =>
    setTimeout(() => {
      el['person-results'].hidden = true;
      const needle = el['person-filter'].value.trim().toLowerCase();
      if (!needle) return;
      const exact = personOptions.find((o) => o.name.toLowerCase() === needle);
      if (exact && !selectedPeople.some((p) => p.id === exact.id)) selectPerson(exact);
    }, BLUR_DELAY_MS),
  );
  el['type-select'].addEventListener('change', updateConfirmEnabled);

  if (addTypeBtn && newTypeInput && addTypeError) {
    newTypeInput.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      event.stopPropagation();
      addTypeBtn.click();
    });
    addTypeBtn.addEventListener('click', async () => {
      const value = newTypeInput.value.trim();
      if (!value) return;
      addTypeError.hidden = true;
      try {
        const res = await fetchFn(field.dataset.vocabularyUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ value }),
          credentials: 'include',
        });
        if (!res.ok) throw new Error('vocabulary rejected the value');
        const data = await res.json();
        typeOptions = data.values ?? typeOptions;
        renderTypeOptions();
        el['type-select'].value = value;
        newTypeInput.value = '';
        updateConfirmEnabled();
      } catch {
        addTypeError.textContent = field.dataset.errAddType ?? '';
        addTypeError.hidden = false;
      }
    });
  }

  el.confirm.addEventListener('click', () => {
    const type = el['type-select'].value;
    const people = [...selectedPeople];
    const target = editingChip;
    if (people.length === 0 || !type) return;
    el['save-error'].hidden = true;
    enqueue(() => (target ? confirmEdit(target, people[0], type) : confirmAdd(people, type)));
  });

  async function confirmEdit(target, person, type) {
    // A removal queued ahead of this edit may have deleted the chip being edited.
    if (!target.isConnected) {
      closeDialog();
      return;
    }
    // Another chip already holding this person and role would make a duplicate credit.
    const taken = [...chipList.querySelectorAll('.chip')].some(
      (chip) =>
        chip !== target &&
        chip.dataset.personId === person.id &&
        chip.dataset.contributionType === type,
    );
    if (taken) {
      showSaveError(field.dataset.errDuplicate ?? field.dataset.errSave);
      return;
    }
    const before = { ...target.dataset };
    setChip(target, person.id, person.name, type);
    if (await autosave()) closeDialog();
    else {
      setChip(target, before.personId, before.personName, before.contributionType);
      showSaveError();
    }
  }

  // One role, many people: skip anyone already holding it and save the whole list in one
  // request, all or nothing, so the page never shows chips the session lacks.
  async function confirmAdd(people, type) {
    const held = new Set(
      credits().filter((c) => c.contributionType === type).map((c) => c.personId),
    );
    const added = people.filter((p) => !held.has(p.id)).map((p) => addChip(p.id, p.name, type));
    if (added.length === 0) {
      closeDialog();
      return;
    }
    if (await autosave()) closeDialog();
    else {
      added.forEach((chip) => chip.remove());
      showSaveError();
    }
  }
}

if (typeof document !== 'undefined') {
  safeInit('[data-credits-dialog]', (root) => initCreditsDialog(root, fetch.bind(window)));
}
