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
  // The control that had focus when the dialog opened; it gets focus back on close.
  let opener = null;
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
    if (opener?.isConnected) opener.focus();
    opener = null;
  };
  const open = () => {
    opener = doc.activeElement;
    root.hidden = false;
    nameInput.focus();
  };
  // Tab and Shift+Tab wrap inside the dialog (aria-modal does not stop the browser's focus order).
  const trapTab = (e) => {
    const stops = [...root.querySelectorAll('input, button')].filter(
      (el) => !el.disabled && !el.hidden,
    );
    const first = stops[0];
    const last = stops[stops.length - 1];
    if (e.shiftKey && doc.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && doc.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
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
    } else if (e.key === 'Tab') {
      trapTab(e);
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
        // Close first so focus returns to the opener before the picker handles the new entity.
        close();
        doc.dispatchEvent(
          new doc.defaultView.CustomEvent('entity-created', {
            detail: { id: result.data.id, name: result.data.name, entityType },
          }),
        );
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
