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
  // One open confirmation per dialog; a stale one (its close was never reported) is dropped.
  const active = new WeakMap();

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
      active.get(dialog)?.();
      dialog.returnValue = '';
      dialog.showModal();
      dialog.querySelector('[data-confirm-cancel]')?.focus();

      let settled = false;
      const cleanup = () => {
        dialog.removeEventListener('click', onClick);
        dialog.removeEventListener('close', onClose);
        active.delete(dialog);
      };
      // The outcome is acted on here, not only on the `close` event, which a browser can
      // deliver late or not at all for a dialog closed by script.
      const settle = (accepted) => {
        if (settled) return;
        settled = true;
        cleanup();
        if (dialog.open) dialog.close(accepted ? 'confirm' : 'cancel');
        if (accepted) {
          trigger.dataset.confirmed = 'true';
          trigger.click();
        } else {
          trigger.focus();
        }
      };
      const onClick = (e) => {
        if (e.target.closest('[data-confirm-accept]')) settle(true);
        else if (e.target.closest('[data-confirm-cancel]')) settle(false);
      };
      // Escape closes the dialog natively with no value.
      const onClose = () => settle(dialog.returnValue === 'confirm');
      dialog.addEventListener('click', onClick);
      dialog.addEventListener('close', onClose);
      active.set(dialog, () => {
        settled = true;
        cleanup();
      });
    },
    true,
  );
}

if (typeof document !== 'undefined') {
  safeInit('[data-confirm-host]', (root) => initConfirmDialog(root));
}
