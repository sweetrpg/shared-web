import { safeInit } from './safe-init.js';

/**
 * Saves a form's fields into the caller's edit session as they are committed.
 *
 * Each `[data-autosave-field]` control POSTs `<name>=<value>` to the form's
 * `data-session-fields-url` on `change`. The form keeps working without this script: submit
 * writes the same values. State is exposed as `data-save-state` on the root
 * (`saving`: a request is in flight; `saved`: the newest request returned 2xx; `failed`: the
 * newest request returned non-2xx or errored; absent before the first change) and, when a
 * `[data-autosave-status]` element exists, as its text from the root's `data-text-saved` /
 * `data-text-failed`.
 */
export function initSessionAutosave(root, fetchFn) {
  const url = root.dataset.sessionFieldsUrl;
  if (!url) throw new Error('data-session-fields-url is required');
  const status = root.querySelector('[data-autosave-status]');

  const setState = (state) => {
    root.dataset.saveState = state;
    if (!status) return;
    if (state === 'saved') status.textContent = root.dataset.textSaved ?? '';
    else if (state === 'failed') status.textContent = root.dataset.textFailed ?? '';
    else status.textContent = '';
  };

  // Only the newest request may set the final state; a slow earlier save must not overwrite it.
  let latest = 0;

  root.addEventListener('change', async (event) => {
    const control = event.target.closest?.('[data-autosave-field]');
    if (!control?.name) return;
    const id = ++latest;
    setState('saving');
    try {
      const res = await fetchFn(url, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ [control.name]: control.value }).toString(),
      });
      if (id === latest) setState(res.ok ? 'saved' : 'failed');
    } catch {
      if (id === latest) setState('failed');
    }
  });
}

if (typeof document !== 'undefined') {
  safeInit('[data-session-autosave]', (root) => initSessionAutosave(root, fetch.bind(window)));
}
