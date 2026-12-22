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

export const DEFAULT_UPLOAD_TIMEOUT_MS = 120000;

/** The upload timeout a root asks for in whole seconds (`data-upload-timeout`), in ms. */
export function uploadTimeoutFor(root) {
  const seconds = Number(root.dataset.uploadTimeout);
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : DEFAULT_UPLOAD_TIMEOUT_MS;
}

/**
 * An uploader that reports progress: an `XMLHttpRequest` POST (`fetch` cannot report upload
 * progress). It resolves with `{ok, status}` like a fetch response, and rejects on a network
 * error, a timeout, or an abort, like fetch does. `onProgress` gets a fraction from 0 to 1 and is
 * only called when the browser knows the body's length. A stalled upload ends after `timeoutMs`
 * (default 120 s), through the same network-error path, so the controls never stay locked.
 */
export function xhrUploader(win, timeoutMs = DEFAULT_UPLOAD_TIMEOUT_MS) {
  return (url, body, onProgress) =>
    new Promise((resolve, reject) => {
      const xhr = new win.XMLHttpRequest();
      xhr.open('POST', url);
      xhr.withCredentials = true;
      xhr.timeout = timeoutMs;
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
 * carries `data-upload-state="uploading"`, the optional `status` element (an aria-live region)
 * shows the current phase's text from the root's `data-text-*`, and the optional `progress`
 * element (a `<progress>`, given `aria-busy` and an accessible name from `data-text-uploading`
 * when it has none) is shown with the average fraction, or left indeterminate while any active
 * upload has not reported one. The status is written only when its text changes, so progress
 * events do not make a screen reader repeat it; it moves to the saving text once the body is sent
 * (fraction 1). `aria-busy` is not set on the root, which holds the live region and would
 * suppress its announcements. When the last upload ends, the status shows `data-text-uploaded`
 * after a success and is cleared after a failure. `onBusyChange(busy)` is called when the busy
 * state changes, so the caller can lock its controls.
 */
export function uploadIndicator(root, { status, progress }, onBusyChange = () => {}) {
  const active = new Map();
  let phaseKey = 'textUploading';
  let lastBusy = false;
  const text = (key) => root.dataset[key] ?? '';
  const setStatus = (value) => {
    if (status && status.textContent !== value) status.textContent = value;
  };
  if (progress && !progress.hasAttribute('aria-label') && !progress.hasAttribute('aria-labelledby')) {
    progress.setAttribute('aria-label', text('textUploading'));
  }

  function render() {
    const busy = active.size > 0;
    if (busy) root.dataset.uploadState = 'uploading';
    else delete root.dataset.uploadState;
    if (busy) setStatus(text(phaseKey));
    if (progress) {
      progress.setAttribute('aria-busy', busy ? 'true' : 'false');
      progress.hidden = !busy;
      const fractions = [...active.values()];
      if (busy && fractions.every((value) => value !== null)) {
        progress.max = 1;
        progress.value = fractions.reduce((sum, value) => sum + value, 0) / fractions.length;
      } else {
        progress.removeAttribute('value');
      }
    }
    if (busy !== lastBusy) {
      lastBusy = busy;
      onBusyChange(busy);
    }
  }

  return {
    begin() {
      const key = Symbol('upload');
      active.set(key, null);
      phaseKey = 'textUploading';
      render();
      return {
        progress(fraction) {
          if (!active.has(key)) return;
          active.set(key, Math.min(1, Math.max(0, fraction)));
          // The whole body is sent; what is left is the server storing it.
          if (fraction >= 1 && text('textSaving')) phaseKey = 'textSaving';
          render();
        },
        phase(textKey) {
          phaseKey = textKey;
          render();
        },
        end(ok) {
          active.delete(key);
          render();
          if (active.size === 0) setStatus(ok ? text('textUploaded') : '');
        },
      };
    },
  };
}

/**
 * Disables controls while an upload runs without losing the keyboard's place: a focused control
 * that gets disabled would drop focus to the page, so the one that had focus is focused again
 * when the controls come back. `getControls()` is read each time, for controls added later.
 * Returns `lock(busy)`.
 */
export function controlLock(doc, getControls) {
  let focused = null;
  return (busy) => {
    const controls = getControls();
    if (busy) {
      focused = controls.includes(doc.activeElement) ? doc.activeElement : null;
    }
    for (const control of controls) control.disabled = busy;
    if (!busy && focused) {
      if (focused.isConnected) focused.focus();
      focused = null;
    }
  };
}

/**
 * Shows a chosen file at once from the browser's own copy instead of waiting for the server to
 * serve it back: `create(file)` returns an object URL, or `null` when the browser has none (the
 * caller then falls back to the server's URL), and `revoke(url)` frees it. An object URL is a
 * `blob:` URL, so a page that sets a Content-Security-Policy needs `blob:` in `img-src`.
 */
export function localPreview(win) {
  const api = win?.URL;
  const can = typeof api?.createObjectURL === 'function' && typeof api?.revokeObjectURL === 'function';
  return {
    create(file) {
      if (!can) return null;
      try {
        return api.createObjectURL(file);
      } catch {
        return null;
      }
    },
    revoke(url) {
      if (!can || !url) return;
      try {
        api.revokeObjectURL(url);
      } catch {
        // Nothing to free.
      }
    },
  };
}

/** `value` as a positive finite number, else `fallback` (a negative, zero, or text setting is ignored). */
export function positiveNumber(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
}
