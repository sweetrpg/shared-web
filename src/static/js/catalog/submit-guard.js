import { safeInit } from './safe-init.js';

/**
 * Keeps a long form from submitting by accident or twice.
 *
 * - Enter in a single-line `<input>` never submits the form: the page's pickers and dialogs have
 *   text inputs with their own Enter behavior. A button, a link, or a `<textarea>` is unaffected.
 * - The first submit goes through and marks the root `data-submitting`; any later submit is
 *   cancelled, so a double click sends one request. A page restored from the back/forward cache
 *   clears the mark.
 */
export function initSubmitGuard(form, win = form.ownerDocument.defaultView) {
  form.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Enter' && event.target.tagName === 'INPUT') event.preventDefault();
    },
    true,
  );

  form.addEventListener('submit', (event) => {
    if (form.hasAttribute('data-submitting')) {
      event.preventDefault();
      return;
    }
    form.setAttribute('data-submitting', '');
  });

  win.addEventListener('pageshow', (event) => {
    if (event.persisted) form.removeAttribute('data-submitting');
  });
}

if (typeof document !== 'undefined') {
  safeInit('[data-submit-guard]', (root) => initSubmitGuard(root));
}
