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
  withCount,
  xhrUploader,
} from './upload-common.js';
import { removeLabel } from './labels.js';

const HOOKS = ['input', 'list', 'error', 'trigger'];
const DEFAULT_MAX_SAMPLES = 5;

/**
 * Stages sample images. Each chosen file uploads to assets-web as `sample-staged/<owner>-<n>`,
 * and the full list of staged names is posted to the edit session as `{sampleAssetIds: [...]}`.
 * A chip is kept only if the session accepted the list; otherwise it is removed again and the
 * file deleted. Removing a chip posts the shorter list, then deletes the file.
 *
 * Hooks inside the root: `data-samples="input|list|error|trigger"`; chips are cloned from
 * `<template data-sample-chip-template>` (with `img.chip-thumbnail`, `.chip-remove`). Text comes
 * from `data-err-*` (`data-err-cap` takes `{n}`), `data-text-alt`, and `data-label-remove-prefix`.
 * Optional `data-samples="status"` (an aria-live region) and `data-samples="progress"` (a
 * `<progress>`) show an uploading state with text from `data-text-uploading`,
 * `data-text-saving` and `data-text-uploaded`; the choose control and the chips' remove buttons
 * are disabled while an upload runs. State is exposed as `data-save-state` on the root
 * (`saved` | `failed`) and `data-upload-state="uploading"` while uploading.
 *
 * `uploader(url, body, onProgress)` posts a file; the default has no progress, the page script
 * passes an XHR one. `prepare(file)` may return a smaller copy to upload (the page script passes
 * `prepareImage`; the size limit applies to its result); `data-max-side`,
 * `data-downscale-min-bytes` and `data-downscale="off"` tune it.
 */
export function initSamplesUpload(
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
    el[hook] = root.querySelector(`[data-samples="${hook}"]`);
    if (!el[hook]) throw new Error(`samples upload hook missing: ${hook}`);
  }
  const chipTemplate = root.querySelector('template[data-sample-chip-template]');
  if (!chipTemplate) throw new Error('samples upload markup is incomplete');
  const maxSamples = positiveNumber(root.dataset.maxSamples, DEFAULT_MAX_SAMPLES);
  const maxBytes = positiveNumber(root.dataset.maxBytes, DEFAULT_MAX_BYTES);
  const stagedURL = (id) => `${assetsURL}/asset/sample-staged/${id}`;
  let latest = 0;
  // Chip changes run one at a time, so a refused save rolls back against the list the previous
  // change left and never restores a chip removed since. `inflight` counts uploads not yet
  // added as a chip, so the cap holds while several are uploading.
  const enqueue = serialQueue();
  let inflight = 0;
  let busy = false;
  const lockRemoves = controlLock(doc, () => [...el.list.querySelectorAll('.chip-remove')]);
  const preview = localPreview(doc.defaultView);
  // The object URL behind a chip's thumbnail, freed when the chip goes.
  const blobs = new WeakMap();
  const freeBlob = (chip) => {
    preview.revoke(blobs.get(chip));
    blobs.delete(chip);
  };
  const indicator = uploadIndicator(
    root,
    {
      status: root.querySelector('[data-samples="status"]'),
      progress: root.querySelector('[data-samples="progress"]'),
    },
    (isBusy) => {
      busy = isBusy;
      updateUploadEnabled();
      lockRemoves(isBusy);
    },
  );

  const chips = () => [...el.list.querySelectorAll('.chip')];
  const ids = () => chips().map((chip) => chip.dataset.id);

  const showError = (key, status) => {
    const raw = root.dataset[`err${key[0].toUpperCase()}${key.slice(1)}`] ?? '';
    const text = key === 'cap' ? withCount(raw, maxSamples) : raw;
    el.error.textContent = status ? `${text} (HTTP ${status})` : text;
    el.error.hidden = false;
  };
  const clearError = () => {
    el.error.hidden = true;
    el.error.textContent = '';
  };

  function updateUploadEnabled() {
    const atCap = chips().length + inflight >= maxSamples;
    el.trigger.setAttribute('aria-disabled', atCap ? 'true' : 'false');
    el.input.disabled = atCap || busy;
  }

  async function saveList() {
    const id = ++latest;
    let ok = false;
    try {
      const res = await fetchFn(sessionURL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sampleAssetIds: ids() }),
        credentials: 'include',
      });
      ok = res.ok;
    } catch {
      // ok stays false
    }
    if (id === latest) root.dataset.saveState = ok ? 'saved' : 'failed';
    return ok;
  }

  function bindRemove(chip) {
    chip.querySelector('.chip-remove').addEventListener('click', () => {
      enqueue(async () => {
        if (!chip.isConnected) return;
        const next = chip.nextSibling;
        chip.remove();
        updateUploadEnabled();
        if (await saveList()) {
          discardStaged(fetchFn, stagedURL(chip.dataset.id));
          freeBlob(chip);
          return;
        }
        el.list.insertBefore(chip, next);
        updateUploadEnabled();
        showError('save');
      });
    });
  }

  function addChip(id, localURL) {
    const chip = chipTemplate.content.firstElementChild.cloneNode(true);
    chip.dataset.id = id;
    const img = chip.querySelector('.chip-thumbnail');
    img.src = localURL ?? stagedURL(id);
    if (localURL) blobs.set(chip, localURL);
    img.alt = root.dataset.textAlt ?? '';
    const remove = chip.querySelector('.chip-remove');
    const label = removeLabel(root, root.dataset.textAlt ?? '');
    remove.title = label;
    remove.setAttribute('aria-label', label);
    bindRemove(chip);
    remove.disabled = busy;
    el.list.appendChild(chip);
    return chip;
  }

  el.list.querySelectorAll('.chip .chip-remove').forEach((button) => bindRemove(button.closest('.chip')));
  updateUploadEnabled();

  el.input.addEventListener('change', async () => {
    const file = el.input.files?.[0];
    if (!file) return;
    if (busy) {
      // A choice made while an upload runs is ignored, not queued behind it.
      el.input.value = '';
      return;
    }
    clearError();
    if (chips().length + inflight >= maxSamples) {
      showError('cap');
      el.input.value = '';
      return;
    }
    // The type is checked now; the size limit applies to what is uploaded, possibly a smaller copy.
    const problem = validateImage(file, Infinity);
    if (problem) {
      showError(problem);
      el.input.value = '';
      return;
    }
    const id = stagedName(owner);
    const local = preview.create(file);
    inflight += 1;
    updateUploadEnabled();
    const tracker = indicator.begin();
    try {
      const toUpload = await prepare(file);
      if (toUpload.size > maxBytes) {
        showError('size');
        inflight -= 1;
        updateUploadEnabled();
        tracker.end(false);
        preview.revoke(local);
        return;
      }
      const body = new doc.defaultView.FormData();
      body.append('file', toUpload);
      const upload = await uploader(stagedURL(id), body, (fraction) => tracker.progress(fraction));
      if (!upload.ok) {
        showError(uploadErrorKey(upload.status), upload.status);
        inflight -= 1;
        updateUploadEnabled();
        tracker.end(false);
        preview.revoke(local);
        return;
      }
    } catch {
      // The request may have reached assets-web before the connection failed.
      discardStaged(fetchFn, stagedURL(id));
      showError('network');
      inflight -= 1;
      updateUploadEnabled();
      tracker.end(false);
      preview.revoke(local);
      return;
    } finally {
      el.input.value = '';
    }
    tracker.phase('textSaving');
    enqueue(async () => {
      let saved = false;
      let counted = true;
      try {
        const chip = addChip(id, local);
        inflight -= 1;
        counted = false;
        updateUploadEnabled();
        saved = await saveList();
        if (!saved) {
          chip.remove();
          freeBlob(chip);
          updateUploadEnabled();
          discardStaged(fetchFn, stagedURL(id));
          showError('save');
        }
      } finally {
        // A throw anywhere above still releases the cap slot and the locked controls.
        if (counted) {
          inflight -= 1;
          updateUploadEnabled();
        }
        tracker.end(saved);
      }
    });
  });
}

if (typeof document !== 'undefined') {
  safeInit('[data-samples-upload]', (root) =>
    initSamplesUpload(
      root,
      fetch.bind(window),
      root.ownerDocument,
      xhrUploader(window, uploadTimeoutFor(root)),
      preparerFor(root, window),
    ),
  );
}
