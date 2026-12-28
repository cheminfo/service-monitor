/**
 * Escape text for an SVG document.
 * @param text - the text
 * @returns it, safe between tags and in an attribute
 */
export function escapeXml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
