/**
 * A picture over the whole app, to look at closely (Simon, 2026-12-17:
 * "able to be viewed in full screen and zoomed in"). Black, whatever the
 * theme, as photo viewers are.
 *
 * - Zoom: the + and − buttons, the mouse wheel or a trackpad pinch (toward
 *   the pointer), two fingers, a double click or double tap (in, at that
 *   spot, or back out), and the keys + − 0. Up to 4×, or further for a big
 *   picture drawn small (utils/imageZoom.ts maxZoom).
 * - Move around a zoomed picture by dragging, or with the arrow keys; it
 *   never slides away from the screen's edges.
 * - Several pictures: the side arrows, a swipe while it isn't zoomed, or
 *   the left and right keys.
 * - Full screen: the button shows only where the browser allows it (not in
 *   every Hub); the viewer already fills the app.
 * - Esc, the close button, or a click beside the picture closes it; focus
 *   goes back to what opened it (MUI Dialog).
 */
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { Box, Button, CircularProgress, Dialog, IconButton, Tooltip, Typography } from '@mui/material';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import CloseIcon from '@mui/icons-material/Close';
import FullscreenIcon from '@mui/icons-material/Fullscreen';
import FullscreenExitIcon from '@mui/icons-material/FullscreenExit';
import ZoomInIcon from '@mui/icons-material/ZoomIn';
import ZoomOutIcon from '@mui/icons-material/ZoomOut';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import {
  clampView,
  distance,
  DOUBLE_TAP_ZOOM,
  fitSize,
  FIT_VIEW,
  maxZoom,
  midpoint,
  rubberBand,
  wheelFactor,
  ZOOM_STEP,
  zoomAt,
  type Size,
  type ZoomView,
} from '../../utils/imageZoom';

export type ViewerImageStatus =
  | 'loading'
  | 'shown'
  | 'fetching'
  | 'blocked'
  | 'locked'
  | 'unavailable';

export interface ViewerImage {
  /** Changes with the picture: zoom starts again for each. */
  key: string;
  alt: string;
  /** Its size in pixels, as listed (the loaded picture's own size wins). */
  width: number;
  height: number;
  src: string | null;
  status: ViewerImageStatus;
  onLoad?: () => void;
  onError?: () => void;
  retry?: () => void;
}

export interface ImageViewerProps {
  open: boolean;
  onClose: () => void;
  image: ViewerImage;
  /** Its place among the pictures it is shown with. */
  index: number;
  count: number;
  onIndexChange: (index: number) => void;
  /** Where it is from, for its name: "Nora Nominator’s comment". */
  about: string;
}

const STATUS_TEXT: Partial<Record<ViewerImageStatus, string>> = {
  fetching: 'Fetching this picture from peers…',
  blocked: 'Its publisher is blocked on your node.',
  locked: 'It wasn’t encrypted to you: only the Minter Admins it was written for can open it.',
  unavailable: 'This picture isn’t available on your node right now.',
};

const iconButtonSx = {
  width: 44,
  height: 44,
  color: '#fff',
  '&:hover': { bgcolor: 'rgba(255,255,255,0.12)' },
  '&.Mui-disabled': { color: 'rgba(255,255,255,0.38)' },
  '&:focus-visible': { outline: '2px solid #fff', outlineOffset: 2 },
} as const;

function canFullscreen(): boolean {
  return typeof document !== 'undefined' && Boolean(document.fullscreenEnabled);
}

export function ImageViewer(props: ImageViewerProps) {
  const { open, onClose, image, index, count, onIndexChange, about } = props;
  const titleId = useId();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullScreen
      aria-labelledby={titleId}
      slotProps={{
        paper: { sx: { bgcolor: '#000', color: '#fff', backgroundImage: 'none' } },
      }}
    >
      <Typography id={titleId} component="h2" className="qmp-visually-hidden">
        {count > 1 ? `Image ${index + 1} of ${count}` : 'Image'} in {about}
      </Typography>
      {/* Keyed: each picture starts fitted. */}
      <ViewerBody
        key={image.key}
        image={image}
        index={index}
        count={count}
        onIndexChange={onIndexChange}
        onClose={onClose}
      />
    </Dialog>
  );
}

interface Gesture {
  kind: 'pan' | 'pinch' | 'swipe';
  view: ZoomView;
  start: { x: number; y: number };
  startDistance: number;
  moved: boolean;
  at: number;
}

function ViewerBody({
  image,
  index,
  count,
  onIndexChange,
  onClose,
}: Pick<ImageViewerProps, 'image' | 'index' | 'count' | 'onIndexChange' | 'onClose'>) {
  const reducedMotion = useReducedMotion();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stage, setStage] = useState<Size>({ width: 0, height: 0 });
  const [natural, setNatural] = useState<Size>({ width: image.width, height: image.height });
  const [view, setView] = useState<ZoomView>(FIT_VIEW);
  const [gesturing, setGesturing] = useState(false);
  const [swipe, setSwipe] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<Gesture | null>(null);
  const lastTap = useRef<{ at: number; x: number; y: number } | null>(null);

  const fitted = fitSize(natural, stage);
  const max = maxZoom(natural, fitted);
  const zoomed = view.scale > 1.001;
  const shown = image.status === 'shown' && Boolean(image.src);

  useLayoutEffect(() => {
    const node = stageRef.current;
    if (!node) return;
    const measure = () => setStage({ width: node.clientWidth, height: node.clientHeight });
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    const onChange = () => setFullscreen(Boolean(root) && document.fullscreenElement === root);
    document.addEventListener('fullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      // Closing the viewer leaves full screen too.
      if (root && document.fullscreenElement === root)
        void document.exitFullscreen?.().catch(() => undefined);
    };
  }, []);

  /** A point on screen, relative to the stage's centre. */
  const fromCentre = useCallback((clientX: number, clientY: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: clientX - rect.left - rect.width / 2, y: clientY - rect.top - rect.height / 2 };
  }, []);

  const settle = useCallback(
    (next: ZoomView) => setView(clampView(next, fitted, stage, max)),
    [fitted, stage, max]
  );
  const zoomTo = (scale: number, point = { x: 0, y: 0 }) =>
    settle(zoomAt(view, Math.min(max, Math.max(1, scale)), point));

  // The wheel needs a listener that isn't passive, to keep the page from scrolling.
  useEffect(() => {
    const node = stageRef.current;
    if (!node || !shown) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const point = fromCentre(event.clientX, event.clientY);
      setView((current) => {
        const scale = Math.min(max, Math.max(1, current.scale * wheelFactor(event)));
        return clampView(zoomAt(current, scale, point), fitted, stage, max);
      });
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, [shown, fromCentre, fitted, stage, max]);

  const go = (step: number) => {
    const next = index + step;
    if (next >= 0 && next < count) onIndexChange(next);
  };

  /** True when the point is on the picture itself (not the black around it). */
  const onPicture = (point: { x: number; y: number }) =>
    Math.abs(point.x - view.x) <= (fitted.width * view.scale) / 2 &&
    Math.abs(point.y - view.y) <= (fitted.height * view.scale) / 2;

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target as HTMLElement).closest('button')) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const point = fromCentre(event.clientX, event.clientY);
    pointers.current.set(event.pointerId, point);
    const points = [...pointers.current.values()];
    setGesturing(true);
    if (points.length >= 2 && shown) {
      gesture.current = {
        kind: 'pinch',
        view,
        start: midpoint(points[0], points[1]),
        startDistance: distance(points[0], points[1]) || 1,
        moved: true,
        at: Date.now(),
      };
    } else if (points.length === 1) {
      gesture.current = {
        kind: zoomed ? 'pan' : 'swipe',
        view,
        start: point,
        startDistance: 0,
        moved: false,
        at: Date.now(),
      };
    }
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId) || !gesture.current) return;
    const point = fromCentre(event.clientX, event.clientY);
    pointers.current.set(event.pointerId, point);
    const g = gesture.current;
    if (g.kind === 'pinch') {
      const points = [...pointers.current.values()];
      if (points.length < 2) return;
      const mid = midpoint(points[0], points[1]);
      const scale = rubberBand(
        (g.view.scale * distance(points[0], points[1])) / g.startDistance,
        1,
        max
      );
      const zoomedView = zoomAt(g.view, scale, g.start);
      setView({ ...zoomedView, x: zoomedView.x + mid.x - g.start.x, y: zoomedView.y + mid.y - g.start.y });
      return;
    }
    const dx = point.x - g.start.x;
    const dy = point.y - g.start.y;
    if (!g.moved && Math.hypot(dx, dy) > 6) g.moved = true;
    if (!g.moved) return;
    if (g.kind === 'pan') {
      setView(clampView({ ...g.view, x: g.view.x + dx, y: g.view.y + dy }, fitted, stage, max));
    } else if (count > 1) {
      setSwipe(dx);
    }
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    const point = fromCentre(event.clientX, event.clientY);
    pointers.current.delete(event.pointerId);
    const g = gesture.current;
    const left = [...pointers.current.values()];
    if (g?.kind === 'pinch' && left.length === 1) {
      // One finger stays down: it moves the picture from here.
      gesture.current = { kind: 'pan', view, start: left[0], startDistance: 0, moved: true, at: Date.now() };
      return;
    }
    if (left.length) return;
    gesture.current = null;
    setGesturing(false);
    if (!g) return;
    if (g.kind === 'pinch') {
      settle(view);
      return;
    }
    if (g.kind === 'swipe' && g.moved) {
      setSwipe(0);
      if (Math.abs(point.x - g.start.x) > 60) go(point.x < g.start.x ? 1 : -1);
      return;
    }
    if (g.moved) return;
    // A tap or a click.
    const now = Date.now();
    const previous = lastTap.current;
    if (
      shown &&
      previous &&
      now - previous.at < 320 &&
      Math.hypot(point.x - previous.x, point.y - previous.y) < 30
    ) {
      lastTap.current = null;
      if (zoomed) settle(FIT_VIEW);
      else if (onPicture(point)) zoomTo(Math.min(max, DOUBLE_TAP_ZOOM), point);
      return;
    }
    lastTap.current = { at: now, x: point.x, y: point.y };
    if (!zoomed && !onPicture(point)) onClose();
  };

  const onPointerCancel = (event: PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size) return;
    gesture.current = null;
    setGesturing(false);
    setSwipe(0);
    settle(view);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if ((event.target as HTMLElement).closest('button') && (event.key === 'Enter' || event.key === ' '))
      return;
    const pan = 80;
    let handled = true;
    if (event.key === '+' || event.key === '=') zoomTo(view.scale * ZOOM_STEP);
    else if (event.key === '-' || event.key === '_') zoomTo(view.scale / ZOOM_STEP);
    else if (event.key === '0') settle(FIT_VIEW);
    else if (event.key === 'ArrowLeft' && zoomed) settle({ ...view, x: view.x + pan });
    else if (event.key === 'ArrowRight' && zoomed) settle({ ...view, x: view.x - pan });
    else if (event.key === 'ArrowLeft') go(-1);
    else if (event.key === 'ArrowRight') go(1);
    else if (event.key === 'ArrowUp' && zoomed) settle({ ...view, y: view.y + pan });
    else if (event.key === 'ArrowDown' && zoomed) settle({ ...view, y: view.y - pan });
    else handled = false;
    if (handled) event.preventDefault();
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void rootRef.current?.requestFullscreen?.().catch(() => undefined);
  };

  const percent = Math.round((view.scale * fitted.width * 100) / (natural.width || 1));
  const statusText = STATUS_TEXT[image.status];

  return (
    <Box
      ref={rootRef}
      onKeyDown={onKeyDown}
      sx={{
        position: 'fixed',
        inset: 0,
        bgcolor: '#000',
        color: '#fff',
        display: 'flex',
        flexDirection: 'column',
        // Hub's light themes never reach in here.
        colorScheme: 'dark',
      }}
    >
      <Box
        role="toolbar"
        aria-label="Image"
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 0.5,
          px: { xs: 0.5, sm: 1.5 },
          py: 0.5,
          minHeight: 56,
          bgcolor: 'rgba(0,0,0,0.6)',
          zIndex: 1,
        }}
      >
        <Typography
          aria-hidden
          sx={{ fontVariantNumeric: 'tabular-nums', px: 1, color: 'rgba(255,255,255,0.85)' }}
        >
          {count > 1 ? `${index + 1} / ${count}` : ''}
        </Typography>
        <Box sx={{ flex: 1 }} />
        <Tooltip title="Zoom out (−)">
          <span>
            <IconButton
              aria-label="Zoom out"
              onClick={() => zoomTo(view.scale / ZOOM_STEP)}
              disabled={!shown || !zoomed}
              sx={iconButtonSx}
            >
              <ZoomOutIcon />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title={zoomed ? 'Fit to the screen (0)' : 'Shown at this size'}>
          <span>
            <Button
              onClick={() => settle(FIT_VIEW)}
              disabled={!shown || !zoomed}
              aria-label={`Zoom ${percent}%. Fit to the screen`}
              sx={{
                minWidth: 64,
                minHeight: 44,
                color: '#fff',
                fontVariantNumeric: 'tabular-nums',
                '&.Mui-disabled': { color: 'rgba(255,255,255,0.6)' },
                '&:focus-visible': { outline: '2px solid #fff', outlineOffset: 2 },
              }}
            >
              {percent}%
            </Button>
          </span>
        </Tooltip>
        <Tooltip title="Zoom in (+)">
          <span>
            <IconButton
              aria-label="Zoom in"
              onClick={() => zoomTo(view.scale * ZOOM_STEP)}
              disabled={!shown || view.scale >= max - 0.001}
              sx={iconButtonSx}
            >
              <ZoomInIcon />
            </IconButton>
          </span>
        </Tooltip>
        {canFullscreen() ? (
          <Tooltip title={fullscreen ? 'Leave full screen' : 'Full screen'}>
            <IconButton
              aria-label={fullscreen ? 'Leave full screen' : 'Full screen'}
              onClick={toggleFullscreen}
              sx={iconButtonSx}
            >
              {fullscreen ? <FullscreenExitIcon /> : <FullscreenIcon />}
            </IconButton>
          </Tooltip>
        ) : null}
        <Tooltip title="Close (Esc)">
          <IconButton aria-label="Close" onClick={onClose} sx={iconButtonSx} autoFocus>
            <CloseIcon />
          </IconButton>
        </Tooltip>
      </Box>

      <Box
        ref={stageRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        sx={{
          position: 'relative',
          flex: 1,
          overflow: 'hidden',
          touchAction: 'none',
          userSelect: 'none',
          cursor: shown ? (zoomed ? (gesturing ? 'grabbing' : 'grab') : 'zoom-in') : 'default',
        }}
      >
        {image.src ? (
          <Box
            component="img"
            src={image.src}
            alt={image.alt}
            draggable={false}
            onLoad={(event) => {
              const img = event.currentTarget as HTMLImageElement;
              if (img.naturalWidth && img.naturalHeight)
                setNatural({ width: img.naturalWidth, height: img.naturalHeight });
              image.onLoad?.();
            }}
            onError={image.onError}
            sx={{
              position: 'absolute',
              left: '50%',
              top: '50%',
              width: fitted.width,
              height: fitted.height,
              maxWidth: 'none',
              transform: `translate(-50%, -50%) translate(${view.x + swipe}px, ${view.y}px) scale(${view.scale})`,
              transformOrigin: 'center',
              transition:
                gesturing || reducedMotion ? 'none' : 'transform 180ms cubic-bezier(0.2, 0, 0, 1)',
              opacity: shown ? 1 : 0,
              willChange: 'transform',
              imageRendering: view.scale * fitted.width > natural.width * 2 ? 'pixelated' : 'auto',
            }}
          />
        ) : null}
        {!shown ? (
          <Box
            role="status"
            sx={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 2,
              p: 3,
              textAlign: 'center',
            }}
          >
            {image.status === 'loading' || image.status === 'fetching' ? (
              <CircularProgress aria-label="Loading the picture" sx={{ color: '#fff' }} />
            ) : null}
            {statusText ? <Typography sx={{ maxWidth: 420 }}>{statusText}</Typography> : null}
            {image.status === 'unavailable' && image.retry ? (
              <Button
                variant="outlined"
                onClick={image.retry}
                sx={{ minHeight: 44, color: '#fff', borderColor: 'rgba(255,255,255,0.6)' }}
              >
                Retry
              </Button>
            ) : null}
          </Box>
        ) : null}
        {count > 1 ? (
          <>
            <NavButton side="left" disabled={index === 0} onClick={() => go(-1)} />
            <NavButton side="right" disabled={index === count - 1} onClick={() => go(1)} />
          </>
        ) : null}
      </Box>

      <Typography
        variant="body2"
        sx={{
          textAlign: 'center',
          px: 2,
          py: 1,
          color: 'rgba(255,255,255,0.7)',
          bgcolor: 'rgba(0,0,0,0.6)',
          visibility: shown && !zoomed ? 'visible' : 'hidden',
        }}
      >
        Double-click, scroll or pinch to zoom. Drag to move around.
      </Typography>
    </Box>
  );
}

function NavButton({
  side,
  disabled,
  onClick,
}: {
  side: 'left' | 'right';
  disabled: boolean;
  onClick: () => void;
}) {
  const label = side === 'left' ? 'Previous image' : 'Next image';
  return (
    <Tooltip title={label}>
      <span
        style={{
          position: 'absolute',
          top: '50%',
          [side]: 8,
          transform: 'translateY(-50%)',
          display: disabled ? 'none' : undefined,
        }}
      >
        <IconButton
          aria-label={label}
          onClick={onClick}
          disabled={disabled}
          sx={{
            ...iconButtonSx,
            width: 48,
            height: 48,
            bgcolor: 'rgba(0,0,0,0.55)',
            '&:hover': { bgcolor: 'rgba(0,0,0,0.75)' },
          }}
        >
          {side === 'left' ? <ChevronLeftIcon /> : <ChevronRightIcon />}
        </IconButton>
      </span>
    </Tooltip>
  );
}
