/**
 * The image viewer's zoom and pan, as plain numbers (after Torq's
 * utils/imageZoom.ts). The picture is drawn to fit the stage, centred, and
 * then moved by `x`, `y` (pixels from the stage's centre) and scaled by
 * `scale` around its own centre: `translate(x, y) scale(scale)`.
 * Points are given relative to the stage's centre too.
 */

export interface Size {
  width: number;
  height: number;
}

export interface ZoomView {
  scale: number;
  x: number;
  y: number;
}

export const FIT_VIEW: ZoomView = { scale: 1, x: 0, y: 0 };
/** One press of zoom in or out. */
export const ZOOM_STEP = 1.5;
/** A double click or tap on a fitted picture. */
export const DOUBLE_TAP_ZOOM = 2.5;

/** The picture's size drawn whole inside the stage (`object-fit: contain`), never larger than it is. */
export function fitSize(natural: Size, stage: Size): Size {
  if (!natural.width || !natural.height || !stage.width || !stage.height) return { ...stage };
  const scale = Math.min(stage.width / natural.width, stage.height / natural.height, 1);
  return { width: natural.width * scale, height: natural.height * scale };
}

/**
 * How far it zooms: at least 4×, and far enough to see the picture's own
 * pixels twice over (a big screenshot drawn small), at most 12×.
 */
export function maxZoom(natural: Size, fitted: Size): number {
  if (!fitted.width) return 4;
  return Math.min(12, Math.max(4, (2 * natural.width) / fitted.width));
}

/** Scale to `scale`, keeping the part of the picture under `point` where it is. */
export function zoomAt(view: ZoomView, scale: number, point: { x: number; y: number }): ZoomView {
  const ratio = scale / view.scale;
  return {
    scale,
    x: point.x - (point.x - view.x) * ratio,
    y: point.y - (point.y - view.y) * ratio,
  };
}

/**
 * Within bounds: scale from 1 (fitted) to `max`, and moved no further than
 * the picture's edge reaching the stage's edge (a picture narrower than the
 * stage stays centred across).
 */
export function clampView(view: ZoomView, fitted: Size, stage: Size, max: number): ZoomView {
  const scale = Math.min(max, Math.max(1, view.scale));
  if (scale <= 1.001) return { ...FIT_VIEW };
  const maxX = Math.max(0, (fitted.width * scale - stage.width) / 2);
  const maxY = Math.max(0, (fitted.height * scale - stage.height) / 2);
  return {
    scale,
    x: Math.min(maxX, Math.max(-maxX, view.x)),
    y: Math.min(maxY, Math.max(-maxY, view.y)),
  };
}

/** Past a limit only a little, as if on a spring, while a pinch is still going. */
export function rubberBand(value: number, min: number, max: number): number {
  if (value < min) return min - (min - value) * 0.25;
  if (value > max) return max + (value - max) * 0.25;
  return value;
}

/**
 * How much one wheel event zooms. A trackpad pinch arrives as a wheel event
 * with Ctrl held, its deltaY 100 × ln(scale); a mouse wheel's notch is
 * lighter, so one notch doesn't jump. Lines and pages count as pixels.
 */
export function wheelFactor(event: {
  deltaY: number;
  deltaMode?: number;
  ctrlKey?: boolean;
  metaKey?: boolean;
}): number {
  const pixels =
    event.deltaMode === 1 ? event.deltaY * 16 : event.deltaMode === 2 ? event.deltaY * 800 : event.deltaY;
  const sensitivity = event.ctrlKey || event.metaKey ? 0.01 : 0.0024;
  return Math.exp(-pixels * sensitivity);
}

export function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function midpoint(
  a: { x: number; y: number },
  b: { x: number; y: number }
): { x: number; y: number } {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}
