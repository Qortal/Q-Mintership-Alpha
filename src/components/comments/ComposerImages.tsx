/**
 * Pictures in the comment editor (Simon, 2026-12-17): "Add image" beside
 * the Post button, or paste a screenshot into the text, or drop files on
 * the editor. Each shows as a thumbnail while it is made ready on this
 * device, with a button to take it out, and opens in the image viewer to
 * check it before posting. What couldn't be added says why, under them.
 */
import { useRef, useState, type ChangeEvent } from 'react';
import { Box, Button, CircularProgress, IconButton, Tooltip, Typography } from '@mui/material';
import AddPhotoAlternateOutlinedIcon from '@mui/icons-material/AddPhotoAlternateOutlined';
import CloseIcon from '@mui/icons-material/Close';
import ErrorOutlineOutlinedIcon from '@mui/icons-material/ErrorOutlineOutlined';
import { COMMENT_IMAGES_MAX, type CommentImage } from '../../data/commentImages';
import { formatBytes } from '../../utils/imagePrep';
import { ImageViewer } from '../common/ImageViewer';
import { useCommentImage } from './useCommentImage';
import type { DraftImage, DraftImages } from './useDraftImages';

/** Whose pictures an edit keeps: they are read as the comment's are. */
export interface ImageOwner {
  name: string;
  adminOnly: boolean;
  viewer: string;
}

const THUMB = 88;

/** "Add image": opens the device's picture picker (the camera too, on a phone). */
export function AddImageButton({ draft }: { draft: DraftImages }) {
  const input = useRef<HTMLInputElement | null>(null);
  const full = draft.count >= COMMENT_IMAGES_MAX;
  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    draft.add([...(event.target.files ?? [])]);
    // The same file can be picked again after it was removed.
    event.target.value = '';
  };
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        tabIndex={-1}
        aria-hidden
        onChange={onChange}
      />
      <Tooltip
        title={
          full
            ? `${COMMENT_IMAGES_MAX} images at most`
            : 'Or paste a screenshot, or drop pictures here'
        }
      >
        <span>
          <Button
            startIcon={<AddPhotoAlternateOutlinedIcon />}
            onClick={() => input.current?.click()}
            disabled={full}
            sx={{ minHeight: 44 }}
          >
            Add image
          </Button>
        </span>
      </Tooltip>
    </>
  );
}

export function ComposerImages({ draft, owner }: { draft: DraftImages; owner?: ImageOwner }) {
  const [viewing, setViewing] = useState<number | null>(null);
  const viewable: DraftImage[] = draft.items.filter(
    (i) => i.kind === 'kept' || i.kind === 'added'
  );
  const failed = draft.items.filter(
    (i): i is Extract<DraftImage, { kind: 'failed' }> => i.kind === 'failed'
  );
  return (
    <>
      {draft.items.length ? (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75, minWidth: 0 }}>
          <Box
            component="ul"
            aria-label="Images in this comment"
            sx={{ listStyle: 'none', m: 0, p: 0, display: 'flex', flexWrap: 'wrap', gap: 1 }}
          >
            {draft.items.map((item, i) => (
              <Thumb
                key={item.key}
                item={item}
                number={i + 1}
                owner={owner}
                onOpen={() => setViewing(viewable.indexOf(item))}
                onRemove={() => draft.remove(item.key)}
              />
            ))}
          </Box>
          <Typography variant="body2" color="text.secondary">
            {draft.count} of {COMMENT_IMAGES_MAX} images
            {draft.bytes ? ` · ${formatBytes(draft.bytes)} to publish` : ''}
          </Typography>
          {draft.note ? (
            <Typography variant="body2" color="text.secondary">
              {draft.note}
            </Typography>
          ) : null}
          {failed.map((f) => (
            <Typography key={f.key} variant="body2" color="error" sx={{ overflowWrap: 'anywhere' }}>
              {f.error}
            </Typography>
          ))}
        </Box>
      ) : null}
      {/* There from the first picture on, so what it says next is read out. */}
      {draft.items.length || draft.said ? (
        <Box role="status" aria-live="polite" className="qmp-visually-hidden">
          {draft.said}
        </Box>
      ) : null}
      {viewing !== null && viewable[viewing] ? (
        <DraftViewer
          items={viewable}
          index={viewing}
          owner={owner}
          onIndexChange={setViewing}
          onClose={() => setViewing(null)}
        />
      ) : null}
    </>
  );
}

function Thumb({
  item,
  number,
  owner,
  onOpen,
  onRemove,
}: {
  item: DraftImage;
  number: number;
  owner?: ImageOwner;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const label =
    item.kind === 'kept' ? `Image ${number}` : `Image ${number}: ${item.fileName || 'pasted'}`;
  return (
    <Box
      component="li"
      sx={(theme) => ({
        position: 'relative',
        width: THUMB,
        height: THUMB,
        borderRadius: 1,
        overflow: 'hidden',
        border: 1,
        borderColor: item.kind === 'failed' ? 'error.main' : theme.palette.divider,
        bgcolor: 'action.hover',
      })}
    >
      {item.kind === 'kept' && owner ? (
        <KeptPicture image={item.image} owner={owner} label={label} onOpen={onOpen} />
      ) : item.kind === 'added' ? (
        <PictureButton src={item.prepared.previewUrl} label={label} onOpen={onOpen} />
      ) : (
        <Box
          sx={{
            width: '100%',
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: item.kind === 'failed' ? 'error.main' : 'text.secondary',
          }}
        >
          {item.kind === 'failed' ? (
            <ErrorOutlineOutlinedIcon aria-label={`${label}: couldn’t be added`} />
          ) : (
            <CircularProgress size={24} aria-label={`${label}: preparing`} />
          )}
        </Box>
      )}
      <Tooltip title="Remove">
        <IconButton
          aria-label={`Remove ${label}`}
          onClick={onRemove}
          sx={{
            position: 'absolute',
            top: 0,
            right: 0,
            width: 44,
            height: 44,
            p: 0,
            '&:hover .qmp-thumb-x, &:focus-visible .qmp-thumb-x': { bgcolor: 'rgba(0,0,0,0.85)' },
          }}
        >
          <Box
            className="qmp-thumb-x"
            sx={{
              width: 26,
              height: 26,
              borderRadius: '50%',
              bgcolor: 'rgba(0,0,0,0.65)',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <CloseIcon sx={{ fontSize: 18 }} />
          </Box>
        </IconButton>
      </Tooltip>
    </Box>
  );
}

function PictureButton({
  src,
  label,
  onOpen,
  onLoad,
  onError,
}: {
  src: string | null;
  label: string;
  onOpen: () => void;
  onLoad?: () => void;
  onError?: () => void;
}) {
  return (
    <Box
      component="button"
      type="button"
      onClick={onOpen}
      aria-label={`Look at ${label}`}
      sx={(theme) => ({
        display: 'block',
        width: '100%',
        height: '100%',
        p: 0,
        border: 0,
        bgcolor: 'transparent',
        cursor: 'zoom-in',
        '&:focus-visible': { outline: `2px solid ${theme.palette.primary.main}`, outlineOffset: -2 },
      })}
    >
      {src ? (
        <Box
          component="img"
          src={src}
          alt=""
          draggable={false}
          onLoad={onLoad}
          onError={onError}
          sx={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }}
        />
      ) : null}
    </Box>
  );
}

function KeptPicture({
  image,
  owner,
  label,
  onOpen,
}: {
  image: CommentImage;
  owner: ImageOwner;
  label: string;
  onOpen: () => void;
}) {
  const state = useCommentImage(image, owner);
  return (
    <PictureButton
      src={state.src}
      label={label}
      onOpen={onOpen}
      onLoad={state.onLoad}
      onError={state.onError}
    />
  );
}

/** The editor's pictures in the image viewer: the new ones from this device, the kept ones from QDN. */
function DraftViewer({
  items,
  index,
  owner,
  onIndexChange,
  onClose,
}: {
  items: DraftImage[];
  index: number;
  owner?: ImageOwner;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}) {
  const item = items[index];
  const common = { index, count: items.length, onIndexChange, onClose, about: 'your comment' };
  if (item.kind === 'kept' && owner)
    return <KeptViewer image={item.image} owner={owner} index={index} common={common} />;
  if (item.kind !== 'added') return null;
  return (
    <ImageViewer
      open
      {...common}
      image={{
        key: item.key,
        alt: `Image ${index + 1}: ${item.fileName || 'pasted'}`,
        width: item.prepared.width,
        height: item.prepared.height,
        src: item.prepared.previewUrl,
        status: 'shown',
      }}
    />
  );
}

function KeptViewer({
  image,
  owner,
  index,
  common,
}: {
  image: CommentImage;
  owner: ImageOwner;
  index: number;
  common: {
    index: number;
    count: number;
    onIndexChange: (index: number) => void;
    onClose: () => void;
    about: string;
  };
}) {
  const state = useCommentImage(image, owner);
  return (
    <ImageViewer
      open
      {...common}
      image={{
        key: image.identifier,
        alt: `Image ${index + 1}`,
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
