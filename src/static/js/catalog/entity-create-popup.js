import { safeInit } from './safe-init.js';

/**
 * The "Create new" popup for publishers, studios and persons. It opens when the page dispatches
 * `show-entity-create` for the root's `data-entity-type`, posts the entered fields to
 * `data-create-url`, and announces the new record with `entity-created` (`detail.id`, `name`,
 * `entityType`) for the pickers. A name that matches a record already listed in a picker of the
 * same type is warned about once; the next click creates it anyway.
 *
 * Without this script the overlay stays hidden and "Create new" does nothing.
 */
export function initEntityCreatePopup(
  root,
  doc = root.ownerDocument,
  loadDuplicates = () => import('./entity-duplicates.js'),
) {
  const hook = (name) => root.querySelector(`[data-popup="${name}"]`);
  const nameInput = hook('name');
  const errorEl = hook('error');
  const submitBtn = hook('submit');
  const cancelBtn = hook('cancel');
  const duplicatesEl = hook('duplicates');
  const entityType = root.dataset.entityType;
  const createURL = root.dataset.createUrl;
  const fieldInputs = [...root.querySelectorAll('[data-popup-field]')];
  const text = root.dataset;
  const fetchFn = (...args) => (root.ownerDocument.defaultView ?? globalThis).fetch(...args);

  let confirmedName = null;
  let duplicateNames = () => [];
  // The match logic is its own module; if it does not load, the popup creates without a warning.
  loadDuplicates()
    .then((module) => {
      duplicateNames = module.duplicateNames;
    })
    .catch(() => {});

  const showError = (message) => {
    errorEl.textContent = message;
    errorEl.hidden = false;
  };
  const clearError = () => {
    errorEl.hidden = true;
    errorEl.textContent = '';
  };
  // The picker option lists for this type: published records plus the caller's own pending ones.
  const typeOptions = () => {
    let options = [];
    doc.querySelectorAll(`[data-entity-type="${entityType}"] .picker-options`).forEach((script) => {
      try {
        options = options.concat(JSON.parse(script.textContent || '[]'));
      } catch (e) {
        // A malformed list contributes no matches.
      }
    });
    return options;
  };
  const clearDuplicates = () => {
    confirmedName = null;
    duplicatesEl.hidden = true;
    duplicatesEl.textContent = '';
    submitBtn.textContent = text.textCreate;
  };
  const close = () => {
    root.hidden = true;
    clearDuplicates();
    nameInput.value = '';
    fieldInputs.forEach((input) => {
      input.value = '';
    });
    clearError();
  };
  const open = () => {
    root.hidden = false;
    nameInput.focus();
  };

  nameInput.addEventListener('input', clearDuplicates);
  cancelBtn.addEventListener('click', close);
  root.addEventListener('click', (e) => {
    if (e.target === root) close();
  });
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
      e.preventDefault();
      submitBtn.click();
    }
  });

  submitBtn.addEventListener('click', () => {
    const name = nameInput.value.trim();
    if (!name) {
      showError(text.textNameRequired);
      return;
    }
    clearError();
    if (confirmedName !== name) {
      const matches = duplicateNames(name, typeOptions(), text.pendingMarker);
      if (matches.length > 0) {
        confirmedName = name;
        duplicatesEl.textContent = `${text.textPrefix} ${matches.join(', ')}`;
        duplicatesEl.hidden = false;
        submitBtn.textContent = text.textAnyway;
        return;
      }
    }
    const fields = { name };
    fieldInputs.forEach((input) => {
      const value = input.value.trim();
      if (value) fields[input.dataset.popupField] = value;
    });

    submitBtn.disabled = true;
    fetchFn(createURL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entityType, fields }),
      credentials: 'include',
    })
      .then((resp) => resp.json().then((data) => ({ ok: resp.ok, data })))
      .then((result) => {
        submitBtn.disabled = false;
        if (!result.ok) {
          showError(result.data.message || text.textFailed);
          return;
        }
        doc.dispatchEvent(
          new doc.defaultView.CustomEvent('entity-created', {
            detail: { id: result.data.id, name: result.data.name, entityType },
          }),
        );
        close();
      })
      .catch(() => {
        submitBtn.disabled = false;
        showError(text.textFailed);
      });
  });

  doc.addEventListener('show-entity-create', (e) => {
    if (e.detail.entityType === entityType) open();
  });
}

if (typeof document !== 'undefined') {
  safeInit('[data-entity-create-popup]', (root) => initEntityCreatePopup(root));
}
