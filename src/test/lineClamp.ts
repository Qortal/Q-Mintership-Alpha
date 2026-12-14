/**
 * The line clamp the page's style rules give an element ('3', '4'), or null when none
 * does: jsdom lays out no text, so a test reads the rule that would cut it off.
 */
export function lineClamp(el: Element): string | null {
  for (const sheet of Array.from(document.styleSheets)) {
    for (const rule of Array.from(sheet.cssRules)) {
      const style = rule as CSSStyleRule;
      if (!style.selectorText || !matches(el, style.selectorText)) continue;
      const value = style.style?.getPropertyValue('-webkit-line-clamp');
      if (value) return value;
    }
  }
  return null;
}

/** False for a selector jsdom can't parse (a vendor pseudo-element). */
function matches(el: Element, selector: string): boolean {
  try {
    return el.matches(selector);
  } catch {
    return false;
  }
}
