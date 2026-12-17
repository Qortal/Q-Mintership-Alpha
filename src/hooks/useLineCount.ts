/**
 * How many lines an element's text takes when shown whole, at the width it
 * has now: its full height (scrollHeight, which counts the lines a line
 * clamp hides too) over its line height. Measured, not guessed from the
 * text's length, and measured again when the element's size changes (a
 * wider screen wraps the same text in fewer lines). 0 until measured.
 */
import { useLayoutEffect, useState } from 'react';

export function useLineCount(node: HTMLElement | null, text: string): number {
  const [lines, setLines] = useState(0);
  useLayoutEffect(() => {
    if (!node) return;
    const measure = () => {
      const lineHeight = lineHeightPx(getComputedStyle(node));
      setLines(lineHeight > 0 ? Math.round(node.scrollHeight / lineHeight) : 0);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [node, text]);
  return lines;
}

/** Browsers give the line height in px; a bare number is times the font size, `normal` about 1.2. */
function lineHeightPx(style: CSSStyleDeclaration): number {
  const fontSize = parseFloat(style.fontSize) || 16;
  const value = parseFloat(style.lineHeight);
  if (!value) return fontSize * 1.2;
  return style.lineHeight.trim().endsWith('px') ? value : value * fontSize;
}
