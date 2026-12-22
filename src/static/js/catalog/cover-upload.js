import { preparerFor } from './image-prepare.js';
import { safeInit } from './safe-init.js';
import {
  DEFAULT_MAX_BYTES,
  discardStaged,
  fetchUploader,
  localPreview,
  positiveNumber,
  serialQueue,
  stagedName,
  uploadErrorKey,
  uploadIndicator,
  uploadTimeoutFor,
  controlLock,
  validateImage,
  xhrUploader,
} from './upload-common.js';

const HOOKS = ['image', 'input', 'remove', 'error'];

/**
 * Stages a cover image. Choosing a file uploads it to assets-web as `cover-staged/<owner>-<n>`
 * (a new name each time, so one submission's file is never overwritten by another), records the
 * name in the edit session, previews it, and deletes the file it replaces. Removing the staged
 * cover deletes the file, clears the session, and restores the live cover (or the placeholder).
 *
 * Hooks inside the root: `data-cover="image|input|remove|error"`, plus optional
 * `data-cover="status"` (an aria-live region) and `data-cover="progress"` (a `<progress>`) that
 * show an uploading state, with its text from `data-text-uploading`, `data-text-saving` and
 * `data-text-uploaded`. The choose and remove controls are disabled while an upload runs. Text
 * comes from `data-err-*`. State is exposed as `data-save-state` on the root (`saved` | `failed`)
 * and `data-upload-state="uploading"` while uploading.
 *
 * `uploader(url, body, onProgress)` posts the file; the default has no progress, the page
 * script passes an XHR one. `prepare(file)` may return a smaller copy to upload (the page script
 * passes `prepareImage`, which downscales a large photo; the size limit applies to its result).
 * Optional `data-max-side`, `data-downscale-min-bytes` and `data-downscale="off"` tune it.
 */
export function initCoverUpload(
  root,
  fetchFn,
  doc = root.ownerDocument,
  uploader = fetchUploader(fetchFn),
  prepare = async (file) => file,
) {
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
  const maxBytes = positiveNumber(root.dataset.maxBytes, DEFAULT_MAX_BYTES);
  const liveURL = root.dataset.liveCoverPath ? `${assetsURL}/${root.dataset.liveCoverPath}` : '';
  // After a removal the preview shows the live cover, or the placeholder when there is none.
  const placeholderURL = root.dataset.placeholderUrl ?? '';
  const stagedURL = (id) => `${assetsURL}/asset/cover-staged/${id}`;
  let busy = false;
  const lock = controlLock(doc, () => [el.input, el.remove]);
  const preview = localPreview(doc.defaultView);
  // The object URL of the file shown now, freed when something else replaces it.
  let shownBlob = '';
  const indicator = uploadIndicator(
    root,
    {
      status: root.querySelector('[data-cover="status"]'),
      progress: root.querySelector('[data-cover="progress"]'),
    },
    (isBusy) => {
      busy = isBusy;
      lock(isBusy);
    },
  );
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
    if (busy) {
      // A choice made while an upload runs is ignored, not queued behind it.
      el.input.value = '';
      return;
    }
    if (file) enqueue(() => uploadCover(file));
  });

  async function uploadCover(chosen) {
    clearError();
    // The type is checked now; the size limit applies to what is actually uploaded, which may be
    // a smaller copy of the chosen file.
    const problem = validateImage(chosen, Infinity);
    if (problem) {
      showError(problem);
      el.input.value = '';
      return;
    }
    const id = stagedName(owner);
    let uploaded = false;
    let succeeded = false;
    // The chosen file shows at once; a failed upload puts the earlier image back.
    const previousSrc = el.image.getAttribute('src');
    const local = preview.create(chosen);
    if (local) el.image.src = local;
    const tracker = indicator.begin();
    try {
      const toUpload = await prepare(chosen);
      if (toUpload.size > maxBytes) {
        showError('size');
        return;
      }
      const body = new doc.defaultView.FormData();
      body.append('file', toUpload);
      const upload = await uploader(stagedURL(id), body, (fraction) => tracker.progress(fraction));
      uploaded = true;
      if (!upload.ok) {
        showError(uploadErrorKey(upload.status), upload.status);
        return;
      }
      tracker.phase('textSaving');
      if (!(await recordInSession(id))) {
        // The file stays: the session may already hold its name, and deleting it would leave
        // the cover pointing at nothing. A retry uses a new name; reclaim removes this one.
        root.dataset.saveState = 'failed';
        showError('record');
        return;
      }
      succeeded = true;
    } catch {
      if (!uploaded) {
        // The upload request threw: the file may have been stored before the connection failed.
        discardStaged(fetchFn, stagedURL(id));
      }
      showError('network');
      return;
    } finally {
      el.input.value = '';
      // The controls come back before the preview swaps in, so a failed or finished upload never
      // leaves them disabled.
      tracker.end(succeeded);
      if (!succeeded && local) {
        if (previousSrc === null) el.image.removeAttribute('src');
        else el.image.src = previousSrc;
        preview.revoke(local);
      }
    }
    const previous = currentId;
    setStaged(id);
    if (previous && previous !== id) discardStaged(fetchFn, stagedURL(previous));
    if (local) {
      // The file is already on screen; no second download of it.
      preview.revoke(shownBlob);
      shownBlob = local;
    } else {
      el.image.src = `${stagedURL(id)}?t=${Date.now()}`;
    }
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
    else el.image.removeAttribute('src');
    preview.revoke(shownBlob);
    shownBlob = '';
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
  safeInit('[data-cover-upload]', (root) =>
    initCoverUpload(
      root,
      fetch.bind(window),
      root.ownerDocument,
      xhrUploader(window, uploadTimeoutFor(root)),
      preparerFor(root, window),
    ),
  );
}
