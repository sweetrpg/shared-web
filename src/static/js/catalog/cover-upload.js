import { safeInit } from './safe-init.js';
import {
  DEFAULT_MAX_BYTES,
  discardStaged,
  serialQueue,
  stagedName,
  uploadErrorKey,
  validateImage,
} from './upload-common.js';

const HOOKS = ['image', 'input', 'remove', 'error'];

/**
 * Stages a cover image. Choosing a file uploads it to assets-web as `cover-staged/<owner>-<n>`
 * (a new name each time, so one submission's file is never overwritten by another), records the
 * name in the edit session, previews it, and deletes the file it replaces. Removing the staged
 * cover deletes the file, clears the session, and restores the live cover (or the placeholder).
 *
 * Hooks inside the root: `data-cover="image|input|remove|error"`. Text comes from `data-err-*`.
 * State is exposed as `data-save-state` on the root (`saved` | `failed`).
 */
export function initCoverUpload(root, fetchFn, doc = root.ownerDocument) {
  const assetsURL = root.dataset.assetsUrl;
  const owner = root.dataset.userSub;
  const sessionURL = root.dataset.sessionUrl;
  if (!assetsURL || !owner || !sessionURL) {
    throw new Error('data-assets-url, data-user-sub and data-session-url are required');
  }
  const el = {};
  for (const hook of HOOKS) {
    el[hook] = root.querySelector(`[data-cover="${hook}"]`);
    if (!el[hook]) throw new Error(`cover upload hook missing: ${hook}`);
  }
  const maxBytes = Number(root.dataset.maxBytes) || DEFAULT_MAX_BYTES;
  const liveURL = root.dataset.liveCoverPath ? `${assetsURL}/${root.dataset.liveCoverPath}` : '';
  // After a removal the preview shows the live cover, or the placeholder when there is none.
  const placeholderURL = root.dataset.placeholderUrl ?? '';
  const stagedURL = (id) => `${assetsURL}/asset/cover-staged/${id}`;
  let currentId = root.dataset.stagedId ?? '';
  // Upload, replace and remove run one at a time so each sees the cover the last one left.
  const enqueue = serialQueue();

  const showError = (key, status) => {
    const text = root.dataset[`err${key[0].toUpperCase()}${key.slice(1)}`] ?? '';
    el.error.textContent = status ? `${text} (HTTP ${status})` : text;
    el.error.hidden = false;
  };
  const clearError = () => {
    el.error.hidden = true;
    el.error.textContent = '';
  };

  async function recordInSession(assetId) {
    const res = await fetchFn(sessionURL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ assetId }),
      credentials: 'include',
    });
    return res.ok;
  }

  function setStaged(id) {
    currentId = id;
    el.remove.hidden = !id;
    const form = root.dataset.discardFormId && doc.getElementById(root.dataset.discardFormId);
    if (form) form.dataset.coverStaged = id ? 'true' : 'false';
  }

  el.remove.hidden = !currentId;

  el.input.addEventListener('change', () => {
    const file = el.input.files?.[0];
    if (file) enqueue(() => uploadCover(file));
  });

  async function uploadCover(file) {
    clearError();
    const problem = validateImage(file, maxBytes);
    if (problem) {
      showError(problem);
      el.input.value = '';
      return;
    }
    const id = stagedName(owner);
    const body = new doc.defaultView.FormData();
    body.append('file', file);
    let uploaded = false;
    try {
      const upload = await fetchFn(stagedURL(id), {
        method: 'POST',
        body,
        credentials: 'include',
      });
      uploaded = true;
      if (!upload.ok) {
        showError(uploadErrorKey(upload.status), upload.status);
        return;
      }
      if (!(await recordInSession(id))) {
        // The file stays: the session may already hold its name, and deleting it would leave
        // the cover pointing at nothing. A retry uses a new name; reclaim removes this one.
        root.dataset.saveState = 'failed';
        showError('record');
        return;
      }
    } catch {
      if (!uploaded) {
        // The upload request threw: the file may have been stored before the connection failed.
        discardStaged(fetchFn, stagedURL(id));
      }
      showError('network');
      return;
    } finally {
      el.input.value = '';
    }
    const previous = currentId;
    setStaged(id);
    if (previous && previous !== id) discardStaged(fetchFn, stagedURL(previous));
    el.image.src = `${stagedURL(id)}?t=${Date.now()}`;
    root.dataset.saveState = 'saved';
  }

  el.remove.addEventListener('click', () => enqueue(removeCover));

  async function removeCover() {
    if (!currentId) return;
    clearError();
    const id = currentId;
    try {
      if (!(await recordInSession(''))) throw new Error('session rejected the removal');
    } catch {
      root.dataset.saveState = 'failed';
      showError('remove');
      return;
    }
    discardStaged(fetchFn, stagedURL(id));
    setStaged('');
    if (liveURL) el.image.src = `${liveURL}?t=${Date.now()}`;
    else if (placeholderURL) el.image.src = placeholderURL;
    root.dataset.saveState = 'saved';
  }

  // Discarding the draft leaves the staged file behind; reclaim it from the browser, since
  // assets-web accepts only browser-originated requests.
  const discardForm = root.dataset.discardFormId && doc.getElementById(root.dataset.discardFormId);
  if (discardForm) {
    discardForm.addEventListener('submit', () => {
      if (currentId) discardStaged(fetchFn, stagedURL(currentId), { keepalive: true });
    });
  }
}

if (typeof document !== 'undefined') {
  safeInit('[data-cover-upload]', (root) => initCoverUpload(root, fetch.bind(window)));
}
