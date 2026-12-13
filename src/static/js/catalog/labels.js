/**
 * Text for a chip's remove button: the root's `data-label-remove-prefix` and the item's name,
 * joined by one space. The prefix may or may not carry a trailing space; the result never has
 * a double space or a dangling one when the prefix is empty or absent.
 */
export function removeLabel(root, name) {
  return `${(root.dataset.labelRemovePrefix ?? '').trimEnd()} ${name}`.trim();
}
