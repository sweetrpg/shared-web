import { safeInit } from './safe-init.js';

const TEXT_LIKE_TYPES = new Set([
  'text', 'search', 'email', 'url', 'tel', 'password', 'number',
  'date', 'datetime-local', 'month', 'week', 'time',
]);

/**
 * Keeps a long form from submitting by accident or twice.
 *
 * - Enter in a text-like `<input>` (`TEXT_LIKE_TYPES`) never submits the form: the page's pickers
 *   and dialogs have text inputs with their own Enter behavior. Buttons, checkboxes, radios, file
 *   inputs, links, and `<textarea>` are unaffected.
 * - The first submit goes through and marks the root `data-submitting`; any later submit is
 *   cancelled, so a double click sends one request. The mark is cleared again when another
 *   listener cancels that submit, and when the page is restored from the back/forward cache. A
 *   browser refusal of `required` and similar constraints fires no submit event, so it never
 *   sets the mark.
 */
export function initSubmitGuard(form, win = form.ownerDocument.defaultView) {
  form.addEventListener(
    'keydown',
    (event) => {
      const target = event.target;
      if (event.key === 'Enter' && target.tagName === 'INPUT' && TEXT_LIKE_TYPES.has(target.type)) {
        event.preventDefault();
      }
    },
    true,
  );

  form.addEventListener('submit', (event) => {
    if (form.hasAttribute('data-submitting')) {
      event.preventDefault();
      return;
    }
    form.setAttribute('data-submitting', '');
    // Later listeners run after this one; a cancel from any of them means nothing was sent.
    win.setTimeout(() => {
      if (event.defaultPrevented) form.removeAttribute('data-submitting');
    }, 0);
  });

  win.addEventListener('pageshow', (event) => {
    if (event.persisted) form.removeAttribute('data-submitting');
  });
}

if (typeof document !== 'undefined') {
  safeInit('[data-submit-guard]', (root) => initSubmitGuard(root));
}
