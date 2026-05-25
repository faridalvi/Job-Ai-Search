/**
 * HTML / text sanitization.
 *
 * Scraped content is untrusted. We NEVER inject scraped HTML back into a page
 * via innerHTML. The UI renders everything as text (React escapes by default),
 * and these helpers convert raw DOM into clean plain text before it is stored.
 */

/** Collapse whitespace and trim. Returns '' for nullish input. */
export function cleanText(input: string | null | undefined): string {
  if (!input) return '';
  return input
    .replace(/ /g, ' ') // nbsp
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extract readable plain text from an element while preserving paragraph breaks.
 * Block-level boundaries become newlines; everything else collapses to spaces.
 */
export function elementToText(el: Element | null): string {
  if (!el) return '';
  const clone = el.cloneNode(true) as HTMLElement;

  // Drop noise we never want in a description.
  clone.querySelectorAll('script, style, noscript, svg, button, [aria-hidden="true"]').forEach((n) => n.remove());

  // Force line breaks around block elements + <br>.
  clone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
  clone.querySelectorAll('p, li, div, h1, h2, h3, h4, h5, h6, tr').forEach((b) => {
    b.append('\n');
  });

  const text = clone.textContent ?? '';
  return text
    .replace(/ /g, ' ')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .trim();
}

/**
 * Strip any HTML tags from a string defensively (used for fields that might
 * contain markup, e.g. when a parser falls back to reading an attribute).
 */
export function stripTags(input: string | null | undefined): string {
  if (!input) return '';
  return cleanText(input.replace(/<[^>]*>/g, ' '));
}

/** Escape a value so it is safe inside a CSV cell. */
export function csvEscape(value: unknown): string {
  const s = value == null ? '' : String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}
