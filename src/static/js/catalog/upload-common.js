export const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
export const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

/**
 * Which `data-err-*` key explains a failed upload response from assets-web: the caller's session
 * is not accepted (`auth`), the per-user pending-upload limit is reached (`limit`, 409), the
 * service is unavailable (`unavailable`, 502/503/504), or anything else (`upload`).
 */
export function uploadErrorKey(status) {
  if (status === 401 || status === 403) return 'auth';
  if (status === 409) return 'limit';
  if (status === 502 || status === 503 || status === 504) return 'unavailable';
  return 'upload';
}

/** The first problem with `file` before it is sent: `type`, `size`, or `null` if it is fine. */
export function validateImage(file, maxBytes = DEFAULT_MAX_BYTES) {
  if (!ALLOWED_TYPES.includes(file.type)) return 'type';
  if (file.size > maxBytes) return 'size';
  return null;
}

let lastStamp = 0;

/**
 * A staged name unique per upload for one owner: `<owner>-<n>`, where `n` is the time in
 * milliseconds and always larger than the last one issued, so two uploads in the same
 * millisecond still get different names.
 */
export function stagedName(owner, now = Date.now()) {
  lastStamp = Math.max(now, lastStamp + 1);
  return `${owner}-${lastStamp}`;
}

/** Best-effort delete of a staged file; a failure is left to assets-web's reclaim job. */
export function discardStaged(fetchFn, url, options = {}) {
  return fetchFn(url, { method: 'DELETE', credentials: 'include', ...options }).catch(() => {});
}

/** `message` with `{n}` replaced by `n`. */
export function withCount(message, n) {
  return (message ?? '').replace('{n}', String(n));
}

/** Runs async tasks one at a time, in order; a task's error does not stop the queue. */
export function serialQueue() {
  let tail = Promise.resolve();
  return (task) => {
    const run = tail.then(task);
    tail = run.catch(() => {});
    return run;
  };
}

/** An uploader that has no progress to report: one `fetch` POST of the form body. */
export function fetchUploader(fetchFn) {
  return (url, body) => fetchFn(url, { method: 'POST', body, credentials: 'include' });
}

/**
 * An uploader that reports progress: an `XMLHttpRequest` POST (`fetch` cannot report upload
 * progress). It resolves with `{ok, status}` like a fetch response, and rejects on a network
 * error, a timeout, or an abort, like fetch does. `onProgress` gets a fraction from 0 to 1 and is
 * only called when the browser knows the body's length.
 */
export function xhrUploader(win) {
  return (url, body, onProgress) =>
    new Promise((resolve, reject) => {
      const xhr = new win.XMLHttpRequest();
      xhr.open('POST', url);
      xhr.withCredentials = true;
      xhr.upload.addEventListener('progress', (event) => {
        if (event.lengthComputable && event.total > 0) onProgress?.(event.loaded / event.total);
      });
      xhr.addEventListener('load', () =>
        resolve({ ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status }),
      );
      for (const name of ['error', 'timeout', 'abort']) {
        xhr.addEventListener(name, () => reject(new Error(`upload ${name}`)));
      }
      xhr.send(body);
    });
}

/**
 * The "this is working" state of an upload area. `begin()` starts one upload and returns a handle
 * with `progress(fraction)`, `phase(textKey)` and `end(ok)`. While any upload is active the root
 * carries `data-upload-state="uploading"` and `aria-busy="true"`, the optional `status` element
 * (an aria-live region) shows the current phase's text from the root's `data-text-*`, and the
 * optional `progress` element (a `<progress>`) is shown with the average fraction, or left
 * indeterminate while any active upload has not reported one. When the last upload ends, the
 * status shows `data-text-uploaded` after a success and is cleared after a failure.
 * `onBusyChange(busy)` lets the caller disable its controls.
 */
export function uploadIndicator(root, { status, progress }, onBusyChange = () => {}) {
  const active = new Map();
  let phaseKey = 'textUploading';
  const text = (key) => root.dataset[key] ?? '';

  function render() {
    const busy = active.size > 0;
    if (busy) root.dataset.uploadState = 'uploading';
    else delete root.dataset.uploadState;
    root.setAttribute('aria-busy', busy ? 'true' : 'false');
    if (status && busy) status.textContent = text(phaseKey);
    if (progress) {
      progress.hidden = !busy;
      const fractions = [...active.values()];
      if (busy && fractions.every((value) => value !== null)) {
        progress.max = 1;
        progress.value = fractions.reduce((sum, value) => sum + value, 0) / fractions.length;
      } else {
        progress.removeAttribute('value');
      }
    }
    onBusyChange(busy);
  }

  return {
    begin() {
      const key = Symbol('upload');
      active.set(key, null);
      phaseKey = 'textUploading';
      if (status) status.textContent = text(phaseKey);
      render();
      return {
        progress(fraction) {
          if (active.has(key)) active.set(key, Math.min(1, Math.max(0, fraction)));
          render();
        },
        phase(textKey) {
          phaseKey = textKey;
          render();
        },
        end(ok) {
          active.delete(key);
          render();
          if (status && active.size === 0) status.textContent = ok ? text('textUploaded') : '';
        },
      };
    },
  };
}
