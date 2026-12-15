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
