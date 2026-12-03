const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&apos;": "'",
  "&#39;": "'",
  "&nbsp;": " ",
  "&rsquo;": "'",
  "&lsquo;": "'",
  "&rdquo;": '"',
  "&ldquo;": '"',
  "&mdash;": "-",
  "&ndash;": "-",
  "&hellip;": "...",
};

function decodeEntities(s: string): string {
  return s
    .replace(/&([a-z]+|#39);/gi, (m) => ENTITIES[m.toLowerCase()] ?? m)
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return code >= 32 && code <= 0x10ffff ? String.fromCodePoint(code) : " ";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = parseInt(hex, 16);
      return code >= 32 && code <= 0x10ffff ? String.fromCodePoint(code) : " ";
    });
}

/**
 * Very small HTML to text. Strips scripts, head, navigation/footer boilerplate,
 * decodes common + numeric entities, and reports whether text was truncated.
 * Output is only ever used as untrusted text, never rendered as HTML.
 */
export function extractPageText(html: string, maxChars: number): { text: string; truncated: boolean } {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = titleMatch ? decodeEntities(titleMatch[1].replace(/<[^>]+>/g, " ")).trim() : "";

  const body = html
    .replace(/<(script|style|noscript|svg|template|head|nav|footer|aside)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\/(p|div|li|h[1-6]|br|tr|article|section)>/gi, ". ")
    .replace(/<[^>]+>/g, " ");

  const decodedBody = decodeEntities(body);
  const combined = title ? `${title}. ${decodedBody}` : decodedBody;
  const cleaned = combined
    .replace(/\s+/g, " ")
    .replace(/(\.\s*){2,}/g, ". ")
    .trim();

  const truncated = cleaned.length > maxChars;
  return { text: truncated ? cleaned.slice(0, maxChars) : cleaned, truncated };
}

export function htmlToText(html: string, maxChars: number): string {
  return extractPageText(html, maxChars).text;
}
