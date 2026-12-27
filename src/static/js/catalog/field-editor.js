import { safeInit } from './safe-init.js';

/**
 * Inline editing of a form's text fields. Each `.field-row[data-field]` shows its value
 * (`.field-display`) until the edit trigger swaps in the control (`.field-input`). A `line` row
 * (`data-field-type="line"`) commits on Enter and cancels when focus leaves the row; a `block` row
 * commits only through its accept button, since Enter must add a line. Escape cancels either. A
 * commit copies the value into the display and saves `{<field>: value}` as JSON to the root's
 * `data-session-fields-url`; the root's `data-save-state` reads `saved` or `failed`. Cancel
 * restores the value the row had when the page loaded. Focus returns to the edit trigger after
 * either.
 *
 * Optional row attributes keep the display's shape: `data-label` is shown in bold before the
 * value, and `data-empty-text` replaces an empty value (with `data-empty-class` added).
 *
 * Without this script the controls stay hidden and the page shows the values without editing.
 */
export function initFieldEditor(root, win = root.ownerDocument.defaultView) {
  const sessionFieldsURL = root.dataset.sessionFieldsUrl;

  const autosave = (field, value) => {
    const failed = () => {
      root.dataset.saveState = 'failed';
    };
    win
      .fetch(sessionFieldsURL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [field]: value }),
        credentials: 'include',
      })
      .then((resp) => {
        root.dataset.saveState = resp.ok ? 'saved' : 'failed';
      })
      .catch(failed);
  };

  root.querySelectorAll('.field-row[data-field]').forEach((row) => {
    const field = row.dataset.field;
    const type = row.dataset.fieldType;
    const display = row.querySelector('.field-display');
    const input = row.querySelector('.field-input');
    const editBtn = row.querySelector('.field-edit-trigger');
    const acceptBtn = row.querySelector('.field-accept-trigger');
    const cancelBtn = row.querySelector('.field-cancel-trigger');
    const originalValue = input.value;
    const doc = row.ownerDocument;

    const setEditing = (editing) => {
      display.hidden = editing;
      input.hidden = !editing;
      editBtn.hidden = editing;
      if (acceptBtn) acceptBtn.hidden = !editing;
      if (cancelBtn) cancelBtn.hidden = !editing;
    };
    const show = (value) => {
      const empty = value.trim() === '' && row.dataset.emptyText;
      if (row.dataset.emptyClass) display.classList.toggle(row.dataset.emptyClass, Boolean(empty));
      display.textContent = '';
      if (empty) {
        display.textContent = row.dataset.emptyText;
        return;
      }
      if (row.dataset.label) {
        const label = doc.createElement('strong');
        label.textContent = row.dataset.label;
        display.append(label, ' ');
      }
      display.append(value);
    };
    const commit = () => {
      show(input.value);
      setEditing(false);
      editBtn.focus();
      autosave(field, input.value);
    };
    // Focus returns to the edit trigger except when the cancel comes from focus leaving the row,
    // which must not pull focus back from wherever the user went.
    const cancel = (refocus = true) => {
      input.value = originalValue;
      setEditing(false);
      if (refocus) editBtn.focus();
    };

    editBtn.addEventListener('click', () => {
      setEditing(true);
      input.focus();
      if (type === 'line') input.select();
    });
    acceptBtn?.addEventListener('click', commit);
    cancelBtn?.addEventListener('click', () => cancel());
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        cancel();
      } else if (e.key === 'Enter' && type === 'line') {
        e.preventDefault();
        commit();
      }
    });

    if (type === 'line') {
      // Leaving the row reads as "changed my mind": cancel, not save. Moving to the row's own
      // Accept or Cancel button does not leave it, so Tab to Accept keeps the edit. Deferred so a
      // click on those buttons (which blurs the input first) runs its own handler first.
      input.addEventListener('blur', (e) => {
        if (e.relatedTarget && row.contains(e.relatedTarget)) return;
        setTimeout(() => {
          if (!input.hidden) cancel(false);
        }, 150);
      });
    }
  });
}

if (typeof document !== 'undefined') {
  safeInit('[data-field-editor]', (root) => initFieldEditor(root));
}
