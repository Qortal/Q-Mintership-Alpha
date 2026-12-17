import { describe, expect, it } from 'vitest';
import {
  clampView,
  fitSize,
  FIT_VIEW,
  maxZoom,
  rubberBand,
  wheelFactor,
  zoomAt,
} from './imageZoom';
import { fileProblem, firstFormat, fitWithin, formatBytes } from './imagePrep';

const stage = { width: 1000, height: 600 };

describe('image viewer zoom', () => {
  it('fits a picture whole in the stage, never larger than it is', () => {
    expect(fitSize({ width: 2000, height: 1000 }, stage)).toEqual({ width: 1000, height: 500 });
    expect(fitSize({ width: 600, height: 1200 }, stage)).toEqual({ width: 300, height: 600 });
    expect(fitSize({ width: 200, height: 100 }, stage)).toEqual({ width: 200, height: 100 });
  });

  it('zooms at least 4×, and far enough to see a big picture’s pixels twice over', () => {
    expect(maxZoom({ width: 2000, height: 1000 }, { width: 1000, height: 500 })).toBe(4);
    expect(maxZoom({ width: 4000, height: 1000 }, { width: 1000, height: 250 })).toBe(8);
    expect(maxZoom({ width: 40_000, height: 100 }, { width: 1000, height: 3 })).toBe(12);
  });

  it('keeps the spot under the pointer where it is', () => {
    const view = zoomAt(FIT_VIEW, 2, { x: 100, y: -50 });
    // A point at the pointer before: (100 - 0) / 1 = 100 from the picture's centre; after: 2 × 100 + x.
    expect(view).toEqual({ scale: 2, x: -100, y: 50 });
    expect(2 * 100 + view.x).toBe(100);
    expect(zoomAt(view, 1, { x: 100, y: -50 })).toEqual({ scale: 1, x: 0, y: 0 });
  });

  it('never lets the picture slide away from the edges, and centres a narrow one across', () => {
    const wide = { width: 1000, height: 500 };
    expect(clampView({ scale: 2, x: 5000, y: -5000 }, wide, stage, 4)).toEqual({
      scale: 2,
      x: 500,
      y: -200,
    });
    const narrow = { width: 300, height: 600 };
    expect(clampView({ scale: 2, x: 400, y: 0 }, narrow, stage, 4)).toEqual({
      scale: 2,
      x: 0,
      y: 0,
    });
    expect(clampView({ scale: 0.5, x: 40, y: 40 }, wide, stage, 4)).toEqual(FIT_VIEW);
    expect(clampView({ scale: 9, x: 0, y: 0 }, wide, stage, 4).scale).toBe(4);
  });

  it('gives a little past the limits during a pinch', () => {
    expect(rubberBand(0.6, 1, 4)).toBeCloseTo(0.9);
    expect(rubberBand(6, 1, 4)).toBeCloseTo(4.5);
    expect(rubberBand(2, 1, 4)).toBe(2);
  });

  it('zooms in on a wheel turned away and out on one turned toward, a trackpad pinch faster', () => {
    expect(wheelFactor({ deltaY: -100 })).toBeGreaterThan(1);
    expect(wheelFactor({ deltaY: 100 })).toBeLessThan(1);
    expect(wheelFactor({ deltaY: -10, ctrlKey: true })).toBeCloseTo(Math.exp(0.1));
    expect(wheelFactor({ deltaY: -1, deltaMode: 1 })).toBeCloseTo(wheelFactor({ deltaY: -16 }));
  });
});

describe('image preparation', () => {
  it('scales down to the longer side, never up', () => {
    expect(fitWithin(5120, 2880, 2560)).toEqual({ width: 2560, height: 1440 });
    expect(fitWithin(1000, 4000, 2560)).toEqual({ width: 640, height: 2560 });
    expect(fitWithin(800, 600, 2560)).toEqual({ width: 800, height: 600 });
  });

  it('refuses what it can’t publish, saying what to do instead', () => {
    const file = (name: string, type: string, size = 1000) => ({ name, type, size });
    expect(fileProblem(file('a.png', 'image/png'))).toBeNull();
    expect(fileProblem(file('photo.JPG', ''))).toBeNull();
    expect(fileProblem(file('logo.svg', 'image/svg+xml'))).toBe(
      'logo.svg: SVG pictures can’t be added. Save it as PNG first.'
    );
    expect(fileProblem(file('IMG_1.HEIC', 'image/heic'))).toBe(
      'IMG_1.HEIC: HEIC photos can’t be read here. Save it as JPEG or PNG first.'
    );
    expect(fileProblem(file('notes.pdf', 'application/pdf'))).toBe(
      'notes.pdf isn’t a picture. Add a PNG, JPEG, WebP or GIF.'
    );
    expect(fileProblem(file('huge.png', 'image/png', 60 * 1024 * 1024))).toBe(
      'huge.png is over 50 MB.'
    );
  });

  it('keeps screenshots lossless first, and saves photos as WebP', () => {
    expect(firstFormat('image/png')).toBe('image/png');
    expect(firstFormat('image/gif')).toBe('image/png');
    expect(firstFormat('image/jpeg')).toBe('image/webp');
    expect(firstFormat('image/webp')).toBe('image/webp');
  });

  it('says sizes in plain words', () => {
    expect(formatBytes(840 * 1024)).toBe('840 KB');
    expect(formatBytes(1.45 * 1024 * 1024)).toBe('1.4 MB');
    expect(formatBytes(10)).toBe('1 KB');
  });
});
