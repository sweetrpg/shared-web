import { safeInit } from './safe-init.js';

const DEFAULT_DELAY_MS = 400;
const MAX_LISTED = 5;

/**
 * A non-blocking notice under the new-volume Title field that lists published volumes with the
 * same title. The page's own endpoint (`data-url`) does the matching and returns
 * `{matches: [{title, url}]}`; this script only asks and shows the answer, so the same-system
 * rule and the title normalization stay on the server. Nothing here stops the form submitting.
 *
 * Any failure (network, non-2xx, malformed reply) hides the notice. A newer question replaces an
 * older one, so a slow earlier reply cannot overwrite the current state.
 */
export function initTitleDuplicates(root, fetchFn, delay = DEFAULT_DELAY_MS) {
  const url = root.dataset.url;
  if (!url) throw new Error('data-url is required');
  const input = root.querySelector('[data-title-input]');
  const notice = root.querySelector('[data-title-notice]');
  if (!input || !notice) throw new Error('title duplicates markup is incomplete');
  const doc = root.ownerDocument;
  const prefix = root.dataset.textPrefix ?? '';
  const systemsSelector = root.dataset.systemsSelector;

  let latest = 0;
  let timer = null;

  const hide = () => {
    notice.hidden = true;
    notice.replaceChildren();
  };

  const show = (matches) => {
    const links = matches.slice(0, MAX_LISTED).map((match) => {
      const a = doc.createElement('a');
      a.href = String(match.url);
      a.textContent = String(match.title);
      return a;
    });
    notice.replaceChildren(prefix ? `${prefix} ` : '');
    links.forEach((a, i) => {
      if (i > 0) notice.append(', ');
      notice.append(a);
    });
    notice.hidden = false;
  };

  const systemIds = () =>
    systemsSelector
      ? [...doc.querySelectorAll(`${systemsSelector} [data-id]`)].map((el) => el.dataset.id)
      : [];

  async function check() {
    const id = ++latest;
    const title = input.value.trim();
    if (!title) {
      hide();
      return;
    }
    const query = new URLSearchParams({ title });
    systemIds().forEach((system) => query.append('system', system));
    try {
      const res = await fetchFn(`${url}?${query}`, { credentials: 'include' });
      if (!res.ok) throw new Error(`status ${res.status}`);
      const body = await res.json();
      if (id !== latest) return;
      if (Array.isArray(body.matches) && body.matches.length > 0) show(body.matches);
      else hide();
    } catch {
      if (id === latest) hide();
    }
  }

  const win = doc.defaultView;
  input.addEventListener('input', () => {
    latest++;
    win.clearTimeout(timer);
    timer = win.setTimeout(check, delay);
  });
  if (input.value.trim()) check();
}

if (typeof document !== 'undefined') {
  safeInit('[data-title-duplicates]', (root) => initTitleDuplicates(root, fetch.bind(window)));
}
