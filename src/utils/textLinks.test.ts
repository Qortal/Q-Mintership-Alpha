import { describe, expect, it } from 'vitest';
import { splitLinks } from './textLinks';

const links = (text: string) =>
  splitLinks(text)
    .filter((p) => p.kind !== 'text')
    .map((p) => `${p.kind} ${p.text}`);

describe('splitLinks', () => {
  it('keeps the text as written, in parts', () => {
    const text = 'See qortal://APP/Q-Tube/channel/Ada, or https://example.com/a?b=1.\nThanks';
    const parts = splitLinks(text);
    expect(parts.map((p) => p.text).join('')).toBe(text);
    expect(parts).toEqual([
      { kind: 'text', text: 'See ' },
      { kind: 'qortal', text: 'qortal://APP/Q-Tube/channel/Ada' },
      { kind: 'text', text: ', or ' },
      { kind: 'web', text: 'https://example.com/a?b=1' },
      { kind: 'text', text: '.\nThanks' },
    ]);
  });

  it('finds web links with http, https or www, in any case', () => {
    expect(links('HTTPS://Example.COM http://a.io/x www.qortal.org/wiki')).toEqual([
      'web HTTPS://Example.COM',
      'web http://a.io/x',
      'web www.qortal.org/wiki',
    ]);
    expect(links('node at https://192.168.1.20:12391/admin/status')).toEqual([
      'web https://192.168.1.20:12391/admin/status',
    ]);
  });

  it('leaves out what ends a sentence, and brackets the link does not open', () => {
    expect(links('(qortal://WEBSITE/Ada). "https://example.com/x"!')).toEqual([
      'qortal qortal://WEBSITE/Ada',
      'web https://example.com/x',
    ]);
    expect(links('see https://en.wikipedia.org/wiki/Mint_(coin))')).toEqual([
      'web https://en.wikipedia.org/wiki/Mint_(coin)',
    ]);
    expect(links('[https://example.com/a]')).toEqual(['web https://example.com/a']);
  });

  it('does not take a scheme alone, or a word that only looks like one, as a link', () => {
    expect(links('https:// and www. and qortal:// and http://localhost')).toEqual([]);
    expect(links('wwwhat.com and ahttps://x.com')).toEqual(['web https://x.com']);
    expect(links(`qortal://APP/${'x'.repeat(400)}`)).toEqual([]);
  });

  it('keeps a qortal:// link inside a web address part of it', () => {
    expect(links('https://example.com/?go=qortal://APP/Ada next')).toEqual([
      'web https://example.com/?go=qortal://APP/Ada',
    ]);
  });

  it('gives the text alone when there are no links', () => {
    expect(splitLinks('no links here')).toEqual([{ kind: 'text', text: 'no links here' }]);
    expect(splitLinks('')).toEqual([]);
  });
});
