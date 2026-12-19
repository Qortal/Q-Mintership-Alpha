/**
 * A comment's pictures, under its words. One picture shows whole, in its
 * own shape (at most 480 × 360 px, less on a phone); two to four share a
 * grid, cropped to fill it. Each opens the image viewer (common/
 * ImageViewer), where the comment's other pictures are a swipe away.
 *
 * The space is kept from the start (the comment lists each picture's size),
 * so nothing jumps as they load. While Core fetches one from peers, or when
 * it can't be shown (blocked, not encrypted to the viewer, not there), the
 * tile says so in a few words.
 */
import { useState } from 'react';
import { Box, Button, ButtonBase, CircularProgress, Typography } from '@mui/material';
import BrokenImageOutlinedIcon from '@mui/icons-material/BrokenImageOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import BlockOutlinedIcon from '@mui/icons-material/BlockOutlined';
import type { CommentImage } from '../../data/commentImages';
import { ImageViewer } from '../common/ImageViewer';
import { useCommentImage, type CommentImageState } from './useCommentImage';

/** The largest a single picture is shown in a comment. */
const SINGLE_MAX = { width: 480, height: 360 };

export interface CommentImagesProps {
  images: readonly CommentImage[];
  /** The comment's publisher: the pictures are read from that name. */
  name: string;
  /** For the Minter Admins only: encrypted pictures, decrypted by Hub. */
  adminOnly: boolean;
  /** The signed-in account (the decrypted copies are kept per viewer). */
  viewer: string;
}

/** The size one picture is drawn in a comment, before a phone's narrower column. */
function singleSize(image: Pick<CommentImage, 'width' | 'height'>): {
  width: number;
  height: number;
} {
  const scale = Math.min(
    1,
    SINGLE_MAX.width / image.width,
    SINGLE_MAX.height / image.height
  );
  return { width: Math.round(image.width * scale), height: Math.round(image.height * scale) };
}

export function CommentImages({ images, name, adminOnly, viewer }: CommentImagesProps) {
  const [open, setOpen] = useState<number | null>(null);
  if (!images.length) return null;
  const count = images.length;
  const label = (i: number) =>
    count === 1 ? `Image from ${name}` : `Image ${i + 1} of ${count} from ${name}`;
  const tiles = images.map((image, i) => (
    <ImageTile
      key={image.identifier}
      image={image}
      name={name}
      adminOnly={adminOnly}
      viewer={viewer}
      alt={label(i)}
      openLabel={
        count === 1 ? 'Open the image in full screen' : `Open image ${i + 1} of ${count} in full screen`
      }
      cover={count > 1}
      onOpen={() => setOpen(i)}
      sx={count === 3 && i === 0 ? { gridRow: 'span 2' } : undefined}
    />
  ));
  const single = singleSize(images[0]);
  return (
    <>
      {count === 1 ? (
        <Box
          sx={{
            width: single.width,
            maxWidth: '100%',
            aspectRatio: `${images[0].width} / ${images[0].height}`,
            borderRadius: 1,
            overflow: 'hidden',
          }}
        >
          {tiles}
        </Box>
      ) : (
        <Box
          role="group"
          aria-label={`${count} images`}
          sx={{
            width: '100%',
            maxWidth: SINGLE_MAX.width,
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gridTemplateRows: count === 2 ? '1fr' : '1fr 1fr',
            aspectRatio: count === 2 ? '2 / 1' : '3 / 2',
            gap: 0.5,
            borderRadius: 1,
            overflow: 'hidden',
          }}
        >
          {tiles}
        </Box>
      )}
      {open !== null ? (
        <CommentImageViewer
          images={images}
          index={open}
          onIndexChange={setOpen}
          onClose={() => setOpen(null)}
          name={name}
          adminOnly={adminOnly}
          viewer={viewer}
          alt={label(open)}
        />
      ) : null}
    </>
  );
}

const TILE_TEXT: Partial<Record<CommentImageState['status'], string>> = {
  fetching: 'Fetching from peers…',
  blocked: 'Blocked on your node',
  locked: 'Not encrypted to you',
  unavailable: 'Not available right now',
};

function ImageTile({
  image,
  name,
  adminOnly,
  viewer,
  alt,
  openLabel,
  cover,
  onOpen,
  sx,
}: {
  image: CommentImage;
  name: string;
  adminOnly: boolean;
  viewer: string;
  alt: string;
  openLabel: string;
  cover: boolean;
  onOpen: () => void;
  sx?: Record<string, unknown>;
}) {
  const state = useCommentImage(image, { name, adminOnly, viewer });
  const shown = state.status === 'shown';
  const problem = state.status === 'blocked' || state.status === 'locked' || state.status === 'unavailable';
  const Icon =
    state.status === 'locked'
      ? LockOutlinedIcon
      : state.status === 'blocked'
        ? BlockOutlinedIcon
        : BrokenImageOutlinedIcon;
  const img = state.src ? (
    <Box
      component="img"
      src={state.src}
      alt={alt}
      loading="lazy"
      decoding="async"
      draggable={false}
      onLoad={state.onLoad}
      onError={state.onError}
      sx={{
        display: 'block',
        width: '100%',
        height: '100%',
        objectFit: cover ? 'cover' : 'contain',
        opacity: shown ? 1 : 0,
        transition: 'opacity 200ms ease',
      }}
    />
  ) : null;
  const backdrop = {
    position: 'relative' as const,
    width: '100%',
    height: '100%',
    minWidth: 0,
    minHeight: 0,
    overflow: 'hidden',
    bgcolor: 'action.hover',
    ...sx,
  };
  if (problem) {
    return (
      <Box
        sx={{
          ...backdrop,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 0.5,
          p: 1,
          textAlign: 'center',
          color: 'text.secondary',
        }}
      >
        <Icon aria-hidden />
        <Typography variant="body2">{TILE_TEXT[state.status]}</Typography>
        {state.status === 'unavailable' ? (
          <Button
            size="small"
            onClick={state.retry}
            aria-label={`Retry: ${alt}`}
            sx={{ minHeight: 44 }}
          >
            Retry
          </Button>
        ) : null}
      </Box>
    );
  }
  return (
    <ButtonBase
      onClick={onOpen}
      aria-label={openLabel}
      sx={(theme) => ({
        ...backdrop,
        display: 'block',
        cursor: 'zoom-in',
        '&:focus-visible': {
          outline: `2px solid ${theme.palette.primary.main}`,
          outlineOffset: -2,
        },
        '& img': { transition: 'opacity 200ms ease, transform 200ms ease' },
        '@media (hover: hover)': { '&:hover img': { transform: cover ? 'scale(1.02)' : 'none' } },
      })}
    >
      {img}
      {!shown ? (
        <Box
          sx={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 1,
            color: 'text.secondary',
          }}
        >
          <CircularProgress size={24} aria-hidden />
          {TILE_TEXT[state.status] ? (
            <Typography variant="body2">{TILE_TEXT[state.status]}</Typography>
          ) : null}
        </Box>
      ) : null}
    </ButtonBase>
  );
}

function CommentImageViewer({
  images,
  index,
  onIndexChange,
  onClose,
  name,
  adminOnly,
  viewer,
  alt,
}: {
  images: readonly CommentImage[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
  name: string;
  adminOnly: boolean;
  viewer: string;
  alt: string;
}) {
  const image = images[index];
  const state = useCommentImage(image, { name, adminOnly, viewer });
  return (
    <ImageViewer
      open
      onClose={onClose}
      index={index}
      count={images.length}
      onIndexChange={onIndexChange}
      about={`${name}’s comment`}
      image={{
        key: image.identifier,
        alt,
        width: image.width,
        height: image.height,
        src: state.src,
        status: state.status,
        onLoad: state.onLoad,
        onError: state.onError,
        retry: state.retry,
      }}
    />
  );
}
