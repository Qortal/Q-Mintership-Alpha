/**
 * Links inside plain text (a comment's), found so the text can show them as
 * links: a `qortal://` link opens in a new Hub tab, a web link (`https://…`,
 * `http://…`, `www.…`) is copied, as Q-Apps can't open web pages (Simon,
 * 2026-12-17). The text itself is never changed: each part is a slice of it.
 */
import { isQortalLink } from '../data/records';

export type TextPart =
  | { kind: 'text'; text: string }
  | { kind: 'qortal'; text: string }
  | { kind: 'web'; text: string };

// Leftmost wins, so a `qortal://` inside a web address stays part of it.
const LINK = /(?:qortal:\/\/|https?:\/\/|www\.)[^\s<>"'`]+/gi;
const CLOSERS: Record<string, string> = { ')': '(', ']': '[', '}': '{' };

/**
 * A found link without what usually follows it in a sentence: a full stop,
 * a comma, a closing quote, or a bracket it doesn't open itself
 * ("(see https://example.com/a_(b))" keeps the "(b)").
 */
function trimEnd(link: string): string {
  let end = link.length;
  for (;;) {
    const last = link[end - 1];
    if (/[.,;:!?*'"…]/.test(last)) {
      end--;
      continue;
    }
    const opener = CLOSERS[last];
    if (opener) {
      const body = link.slice(0, end);
      if (body.split(last).length > body.split(opener).length) {
        end--;
        continue;
      }
    }
    return link.slice(0, end);
  }
}

function isWebLink(link: string): boolean {
  // At least a dot after the scheme: "https://" or "www." alone aren't links.
  const rest = link.replace(/^(https?:\/\/|www\.)/i, '');
  return /^[^/?#]*[a-z0-9-]\.[a-z]{2,}/i.test(rest) || /^\d{1,3}(\.\d{1,3}){3}\b/.test(rest);
}

/** `text` in parts: plain text, `qortal://` links and web links, in order. */
export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let from = 0;
  for (const m of text.matchAll(LINK)) {
    const link = trimEnd(m[0]);
    const at = m.index;
    const kind = /^qortal:\/\//i.test(link)
      ? isQortalLink(link) && link.length > 'qortal://'.length
        ? 'qortal'
        : null
      : isWebLink(link)
        ? 'web'
        : null;
    if (!kind) continue;
    if (at > from) parts.push({ kind: 'text', text: text.slice(from, at) });
    parts.push({ kind, text: link });
    from = at + link.length;
  }
  if (from < text.length) parts.push({ kind: 'text', text: text.slice(from) });
  return parts;
}
