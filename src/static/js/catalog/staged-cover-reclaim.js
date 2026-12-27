import { safeInit } from './safe-init.js';

/**
 * Best-effort cleanup of a staged cover when a form that discards its session is submitted.
 * The assets service only accepts browser-originated requests, so the page deletes the file
 * itself: on submit it sends `DELETE <data-assets-url>/<data-staged-cover-path>` with credentials
 * and `keepalive`, so the request outlives the navigation. A failure is ignored; the periodic
 * reclaim job is the durable backstop.
 *
 * Without this script the discard still works and the staged file waits for the reclaim job.
 */
export function initStagedCoverReclaim(form, win = form.ownerDocument.defaultView) {
  form.addEventListener('submit', () => {
    const url = `${form.dataset.assetsUrl}/${form.dataset.stagedCoverPath}`;
    win.fetch(url, { method: 'DELETE', credentials: 'include', keepalive: true }).catch(() => {});
  });
}

if (typeof document !== 'undefined') {
  safeInit('[data-reclaim-staged-cover]', (root) => initStagedCoverReclaim(root));
}
