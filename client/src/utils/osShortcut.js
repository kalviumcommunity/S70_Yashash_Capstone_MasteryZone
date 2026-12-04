/**
 * Operating System detection & strict keyboard shortcut utilities
 * Ensures Cmd+K works strictly on macOS and Ctrl+K works strictly on Windows/Linux.
 */

export function isMacOS() {
  if (typeof navigator === "undefined") return false;
  const platform =
    navigator.userAgentData?.platform ||
    navigator.platform ||
    navigator.userAgent ||
    "";
  return /mac|iphone|ipad|ipod/i.test(platform);
}

/**
 * Returns the OS-appropriate shortcut pill text:
 * - macOS: "⌘K"
 * - Windows / Linux / Other: "Ctrl+K"
 */
export function getSearchShortcutLabel() {
  return isMacOS() ? "⌘K" : "Ctrl+K";
}

/**
 * Strictly checks whether a keyboard event matches the OS-specific search shortcut:
 * - macOS: ONLY Cmd (metaKey) + K (without Ctrl/Alt)
 * - Windows / Linux / Other: ONLY Ctrl (ctrlKey) + K (without Meta/Alt)
 */
export function matchesSpotlightShortcut(event) {
  if (!event) return false;
  const isK =
    (typeof event.key === "string" && event.key.toLowerCase() === "k") ||
    event.code === "KeyK";
  if (!isK) return false;

  if (isMacOS()) {
    return Boolean(event.metaKey && !event.ctrlKey && !event.altKey);
  }
  return Boolean(event.ctrlKey && !event.metaKey && !event.altKey);
}
