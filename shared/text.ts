/**
 * Text clean-up shared by the browser and the server. Control and format characters
 * (including bidirectional overrides) are replaced with spaces so they cannot smuggle
 * formatting into prompts or the page, then whitespace is collapsed.
 */
export function cleanText(value: string): string {
  return value
    .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Shortens text to `max` characters, ending with an ellipsis when cut. */
export function clipText(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 1).trimEnd()}…`;
}
