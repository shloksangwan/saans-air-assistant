/**
 * localStorage helpers. Everything stays on the user's device; values are re-validated
 * on read because storage can be edited or corrupted.
 */
const PREFIX = 'saans:';

export function loadStored<T>(key: string, sanitize: (raw: unknown) => T | null): T | null {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    return raw === null ? null : sanitize(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveStored(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Private mode or a full quota: the app keeps working without persistence.
  }
}
