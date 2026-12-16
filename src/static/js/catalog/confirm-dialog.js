import { safeInit } from './safe-init.js';

/**
 * Asks before a destructive control acts. A click on `[data-confirm-dialog="<id>"]` inside the
 * root is cancelled and the `<dialog>` with that id opens as a modal. Its `[data-confirm-accept]`
 * button closes it and repeats the click, which then goes through; `[data-confirm-cancel]` or
 * Escape closes it and returns focus to the control. Triggers may be added to the page later
 * (the check is a delegated listener on the root).
 *
 * Without `<dialog>` support, or if this script does not load, the control acts at once.
 */
export function initConfirmDialog(root, doc = root.ownerDocument) {
  root.addEventListener(
    'click',
    (event) => {
      const trigger = event.target.closest?.('[data-confirm-dialog]');
      if (!trigger || !root.contains(trigger)) return;
      if (trigger.dataset.confirmed === 'true') {
        delete trigger.dataset.confirmed;
        return;
      }
      const dialog = doc.getElementById(trigger.dataset.confirmDialog);
      if (!dialog || typeof dialog.showModal !== 'function') return;

      event.preventDefault();
      event.stopImmediatePropagation();
      dialog.returnValue = '';
      dialog.showModal();
      dialog.querySelector('[data-confirm-cancel]')?.focus();

      const finish = (accepted) => {
        dialog.close(accepted ? 'confirm' : 'cancel');
      };
      const onClick = (e) => {
        if (e.target.closest('[data-confirm-accept]')) finish(true);
        else if (e.target.closest('[data-confirm-cancel]')) finish(false);
      };
      dialog.addEventListener('click', onClick);
      dialog.addEventListener(
        'close',
        () => {
          dialog.removeEventListener('click', onClick);
          if (dialog.returnValue === 'confirm') {
            trigger.dataset.confirmed = 'true';
            trigger.click();
          } else {
            trigger.focus();
          }
        },
        { once: true },
      );
    },
    true,
  );
}

if (typeof document !== 'undefined') {
  safeInit('[data-confirm-host]', (root) => initConfirmDialog(root));
}
