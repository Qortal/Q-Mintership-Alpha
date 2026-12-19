/**
 * Full window's columns (crowetic, 2026-12-19: "the full width setting … is still super
 * wonky"): cards side by side without empty columns, and Decisions' small sections sharing
 * a row instead of each taking a band of the page.
 */
import { describe, expect, it } from 'vitest';
import { CARD_COLUMN, flowColumns, panelFlex, panelRow, stackColumns } from './flowColumns';

describe('flowColumns', () => {
  it('fits as many columns as there is room for, one on a narrow page', () => {
    expect(flowColumns(CARD_COLUMN).gridTemplateColumns).toBe(
      'repeat(auto-fill, minmax(min(100%, 640px), 1fr))'
    );
  });

  it('never makes more columns than cards, so a lone card has no empty column beside it', () => {
    expect(flowColumns(CARD_COLUMN, { cards: 1 }).gridTemplateColumns).toBe(
      'repeat(auto-fill, minmax(max(min(100%, 640px), calc((100% - 0px) / 1)), 1fr))'
    );
    expect(flowColumns(CARD_COLUMN, { cards: 3 }).gridTemplateColumns).toBe(
      'repeat(auto-fill, minmax(max(min(100%, 640px), calc((100% - 20px) / 3)), 1fr))'
    );
  });

  it('can keep cards to a width of their own, the rest of the row left free', () => {
    const two = flowColumns(560, { cards: 2, max: 900 });
    expect(two.gridTemplateColumns).toBe(
      'repeat(auto-fill, minmax(max(min(100%, 560px), calc((100% - 10px) / 2)), 1fr))'
    );
    expect(two.maxWidth).toBe(1810);
    expect(flowColumns(560, { cards: 1, max: 900 }).maxWidth).toBe(900);
    expect('maxWidth' in flowColumns(560, { max: 900 })).toBe(false);
  });
});

describe('panelFlex', () => {
  it('starts a panel as wide as its cards side by side, and grows it by its share', () => {
    expect(panelFlex(1).flex).toBe('1 1 min(100%, 668px)');
    // Three cards and the gaps between them: 3 × 640 + 2 × 10, plus the panel's edges.
    expect(panelFlex(3).flex).toBe('3 1 min(100%, 1968px)');
    // An empty one (a skeleton, an error) is sized as one card.
    expect(panelFlex(0).flex).toBe('1 1 min(100%, 668px)');
  });

  it('stops a panel left alone in a wide row at a card’s widest, but never in one column', () => {
    const rule = Object.entries(panelFlex(1)).find(([key]) => key.startsWith('@container'));
    // Only once two one-card panels fit a row (2 × 668 + 20).
    expect(rule?.[0]).toBe('@container panel-flow (min-width: 1356px)');
    expect(rule?.[1]).toEqual({ maxWidth: 988 });
    expect(panelRow.containerName).toBe('panel-flow');
    expect(panelRow.flexWrap).toBe('wrap');
  });

  it('keeps each panel as tall as its own cards, not as the tallest in its row', () => {
    // An open comment thread in one panel would leave an empty frame beside it.
    expect(panelRow.alignItems).toBe('flex-start');
    expect(panelFlex(2)).not.toHaveProperty('display');
  });
});

describe('stackColumns', () => {
  it('fills up to one column a card, each at least the given width, none wider than max', () => {
    const three = stackColumns(560, { cards: 3, max: 900 });
    expect(three.columnWidth).toBe('560px');
    expect(three.columnCount).toBe(3);
    // Three cards of 900 and the two gaps between them.
    expect(three.maxWidth).toBe(2724);
    // A card is never split between two columns.
    expect(three['& > *']).toEqual({ breakInside: 'avoid' });
    expect(stackColumns(560, { cards: 0, max: 900 }).columnCount).toBe(1);
  });
});
