/**
 * An open comments section (loaded on demand by CommentsSection): who may
 * write (anyone signed in with a registered name; otherwise how to sign in or
 * register one), the newest 20 comments with their replies and "Show more",
 * and replying, editing, deleting, hiding (Minter Admins) and muting (this
 * device). Every write is explained in its Hub step first, and shows at once
 * once Hub sends it. Refreshes every minute while open and visible.
 *
 * A Minter Admin also reads the comments for the Minter Admins only, in the
 * same thread (data/adminNotes.ts, decrypted with their key), and picks for
 * each new comment who can read it: everyone, or the Minter Admins only
 * (encrypted to them). A reply to one for the Minter Admins is one too; an
 * edit keeps its comment's kind. Nobody else reads or sees them.
 *
 * A nomination's comments from the nominee's earlier nominations stay, under
 * "Comments from previous nominations" below this one's, folded until opened
 * (only then are they read), each marked with its nomination (EarlierTag);
 * they can be read there, not answered (Simon, 2026-11-24: "I want the old
 * comments to stay … maybe the old comments can be expendable then for
 * preview").
 *
 * Long threads stay easy to follow (Minter Admins, 2026-12-19, of a kick
 * with over 70 replies): the viewer picks the order (CommentsToolbar;
 * threads by latest activity, or every comment and reply by time), what was
 * posted since they last opened these comments is marked New with Next new
 * to go through it, and replies and the comments they answer lead to each
 * other (commentNav.ts). In threads each reply sits under what it answers,
 * and a comment's "N replies" hides or shows its branch (CommentTree).
 * Threads keep their places while the section is open, so nothing moves
 * under the reader; a new comment goes first. A reply is written right under
 * the comment it answers, and once published the list goes to it (before, it
 * could land far below, out of sight).
 */
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  type ReactNode,
} from 'react';
import { useLocation } from 'react-router-dom';
import {
  Box,
  Button,
  FormControlLabel,
  Radio,
  RadioGroup,
  TextField,
  Typography,
} from '@mui/material';
import OpenInNewOutlinedIcon from '@mui/icons-material/OpenInNewOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import HistoryOutlinedIcon from '@mui/icons-material/HistoryOutlined';
import { COMMENT_MAX, commentTextProblems, type CommentRecord } from '../../data/commentRecords';
import { adminThreadKey, loadAdminThread, type AdminThreadData } from '../../data/adminNotes';
import {
  COMMENTS_PAGE,
  commentThreadKey,
  loadCommentThread,
  type CommentThreadData,
} from '../../data/comments';
import {
  ancestorsOf,
  buildThreads,
  byActivity,
  inTimeOrder,
  repliesByComment,
  replyTree,
  searchKeys,
  treeOrder,
  treeParents,
  type CommentOrder,
  type CommentTarget,
  type CommentThread,
  type CommentView,
} from '../../data/commentThread';
import { markCommentsSeen, useCommentsSeen } from '../../data/commentsSeen';
import { invalidate } from '../../data/query';
import { useAdmins } from '../../hooks/useData';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useQuery } from '../../hooks/useQuery';
import { settleOptimistic, useMutedNames, useOptimisticComments } from '../../state/comments';
import { signIn, signerOf, useSession } from '../../state/session';
import { formatCount, plural } from '../../utils/format';
import { openQortalLink } from '../../utils/links';
import { deleteComment, editComment, postComment, setCommentHidden } from '../../writes/comments';
import { deleteAdminComment, editAdminComment, postAdminComment } from '../../writes/adminNotes';
import type { WriteStage } from '../../writes/runner';
import type { ImageInput } from '../../writes/commentImages';
import { focusElement } from '../../utils/focus';
import { ErrorState, ListSkeleton, TruncatedNote } from '../common/states';
import { ExpandChevron } from '../common/ExpandChevron';
import { NAMES_APP_LINK } from '../../constants/links';
import {
  DeleteCommentDialog,
  HideCommentDialog,
  PublishCommentDialog,
  type PublishMode,
} from './CommentDialogs';
import { ReplyComposerBox } from './CommentReplies';
import { CommentTree, type TreeItem } from './CommentTree';
import { useReplyFolds } from './replyFolds';
import { AddImageButton, ComposerImages, type ImageOwner } from './ComposerImages';
import { draftImagesProblem, useDraftImages, type DraftImages } from './useDraftImages';
import { CommentItem, type CommentViewer } from './CommentItem';
import { commentOfState, goToComment } from './commentLinkState';
import { CommentNavContext, useCommentNavValue } from './commentNav';
import { CommentsToolbar } from './CommentsToolbar';
import { ORDER_DESCRIPTION, useCommentOrder } from './useCommentOrder';
import type { AnswerBadges } from './answerBadges';
import { APP_NAME } from '../../constants/plus';

const REFRESH_MS = 60_000;

/** Who a new comment is for: everyone, or the Minter Admins only (encrypted to them). */
export type CommentAudience = 'public' | 'admins';

type Dialog =
  | {
      kind: 'publish';
      mode: PublishMode;
      text: string;
      /** Its pictures, in order: the ones an edit keeps and the new ones. */
      images: ImageInput[];
      about: CommentView | null;
      audience: CommentAudience;
    }
  | { kind: 'delete'; comment: CommentView }
  | { kind: 'hide'; comment: CommentView; hide: boolean };

interface Inline {
  mode: 'reply' | 'edit';
  /** The comment answered (shown right under it) or edited (in its place). */
  comment: CommentView;
  text: string;
  error: string | null;
  /** A reply's: picked by a Minter Admin, or the Minter Admins only under one of theirs. */
  audience: CommentAudience;
}

/** Comments for the Minter Admins here that weren't encrypted to the viewer: why the count is higher. */
function lockedText(count: number): string {
  return count === 1
    ? '1 comment for the Minter Admins here wasn’t encrypted to you, so it isn’t shown.'
    : `${formatCount(count)} comments for the Minter Admins here weren’t encrypted to you, so they aren’t shown.`;
}

export interface CommentsPanelProps {
  id: string;
  target: CommentTarget;
  label: string;
  /** What each Minter Admin chose, for the badge next to their comments. */
  answers?: AnswerBadges;
}

export default function CommentsPanel({ id, target, label, answers }: CommentsPanelProps) {
  const session = useSession();
  const signer = signerOf(session);
  const author = signer && session.name ? { ...signer, name: session.name } : null;
  const admins = useAdmins();
  const isAdmin = Boolean(signer && admins.data?.signers.some((a) => a.member === signer.address));
  const adminCount = admins.data?.signers.length ?? 0;
  const viewer: CommentViewer = {
    signedIn: Boolean(signer),
    address: signer?.address ?? '',
    name: signer ? session.name : null,
    isAdmin,
  };
  // What a Minter Admin writes for the Minter Admins only goes under their name, encrypted.
  const adminWriter = isAdmin && signer ? { ...signer, name: session.name } : null;

  const [limit, setLimit] = useState(COMMENTS_PAGE);
  // The earlier nominations' comments read so far: none while their fold is closed.
  const [earlierLimit, setEarlierLimit] = useState(0);
  const earlierId = useId();
  const query = useQuery(
    commentThreadKey(target, limit, earlierLimit),
    (force) => loadCommentThread(target, limit, { force, earlierLimit }),
    { refreshMs: REFRESH_MS }
  );
  // "Show more" reads under a new key: keep the comments on screen meanwhile.
  const [kept, setKept] = useState<CommentThreadData | null>(null);
  if (query.data && query.data !== kept) setKept(query.data);
  const data = query.data ?? kept;

  // A Minter Admin's: the comments for the Minter Admins, once the public ones are in
  // (a reply among them may answer one of those).
  const viewerAddress = signer?.address ?? '';
  const adminQuery = useQuery(
    isAdmin && data ? adminThreadKey(viewerAddress, target, limit, earlierLimit) : null,
    (force) =>
      loadAdminThread(viewerAddress, target, data?.rows ?? [], limit, { force, earlierLimit }),
    { refreshMs: REFRESH_MS }
  );
  const [keptAdmin, setKeptAdmin] = useState<AdminThreadData | null>(null);
  if (adminQuery.data && adminQuery.data !== keptAdmin) setKeptAdmin(adminQuery.data);
  const adminData = isAdmin ? (adminQuery.data ?? keptAdmin) : null;

  const { muted, setMuted } = useMutedNames();
  const keys = useMemo(() => searchKeys(target), [target]);
  const optimistic = useOptimisticComments(keys);
  // Both kinds in one thread: the public bodies win for public comments.
  const merged = useMemo(() => {
    if (!data) return null;
    if (!adminData) return { rows: data.rows, bodies: data.bodies };
    return {
      rows: [...data.rows, ...adminData.rows],
      bodies: new Map([...adminData.bodies, ...data.bodies]),
    };
  }, [data, adminData]);
  // This round's threads, and the earlier nominations' apart (what this device just did to
  // one of those stays with it; anything new is this round's).
  const [threads, earlierThreads] = useMemo(() => {
    if (!merged || !data) return [null, null];
    const earlierRefs = new Set(merged.rows.filter((r) => r.earlier).map((r) => r.ref));
    const mine = isAdmin ? optimistic.comments : optimistic.comments.filter((o) => !o.adminOnly);
    const build = (earlier: boolean) =>
      buildThreads({
        rows: merged.rows.filter((r) => Boolean(r.earlier) === earlier),
        bodies: merged.bodies,
        hides: data.hides,
        muted,
        optimistic: mine.filter((o) => earlierRefs.has(o.ref) === earlier),
        optimisticHides: optimistic.hides,
      });
    return [build(false), build(true)];
  }, [merged, data, muted, optimistic, isAdmin]);
  const earlierCount = merged ? merged.rows.filter((r) => r.earlier).length : 0;

  // The order the viewer picked (kept on this device). By activity, threads keep the places
  // they had when shown: placed afresh when the order changes or more are read, so a refresh
  // or the viewer's own reply moves nothing under the reader (a new thread goes first).
  const [order, chooseOrder] = useCommentOrder();
  const [ranks, setRanks] = useState<{ key: string; map: Map<string, number> } | null>(null);
  const rankKey = data ? `${order}:${data.limit}:${adminData ? 'admins' : ''}` : '';
  if (threads && order === 'activity' && ranks?.key !== rankKey) {
    const placed = byActivity(threads);
    setRanks({ key: rankKey, map: new Map(placed.map((t, i) => [t.comment.ref, i])) });
  }
  const rankMap = ranks?.key === rankKey ? ranks.map : undefined;
  const ordered = useMemo<CommentThread[] | null>(
    () => (threads && order === 'activity' ? byActivity(threads, rankMap) : null),
    [threads, order, rankMap]
  );
  const flat = useMemo(
    () => (threads && order !== 'activity' ? inTimeOrder(threads, order) : null),
    [threads, order]
  );
  // In threads, each reply under what it answers.
  const trees = useMemo(() => ordered?.map((t) => replyTree(t)) ?? null, [ordered]);
  const earlierTrees = useMemo(
    () => earlierThreads?.map((t) => replyTree(t)) ?? null,
    [earlierThreads]
  );
  // What the list shows at its top level, and every comment in the order shown.
  const topLevel = useMemo(() => flat ?? ordered?.map((t) => t.comment) ?? [], [flat, ordered]);
  const shown = useMemo(() => flat ?? trees?.flatMap((t) => treeOrder(t)) ?? [], [flat, trees]);

  // New since the viewer last opened these comments: the time seen is taken once, when they
  // show, and kept while open (what arrives meanwhile is new too); then they count as seen.
  const ownKeys = useMemo(() => target.keys.map((span) => span.key), [target]);
  const seenAt = useCommentsSeen(viewerAddress || null, ownKeys);
  const seenWho = `${viewerAddress}|${ownKeys.join('+')}`;
  const [since, setSince] = useState<{ who: string; at: number | null } | null>(null);
  if (data && since?.who !== seenWho) setSince({ who: seenWho, at: seenAt });
  const sinceAt = since?.who === seenWho ? since.at : null;
  const newList = useMemo(
    () =>
      sinceAt === null
        ? []
        : shown.filter(
            (v) =>
              v.postedAt > sinceAt &&
              !v.pending &&
              v.status === 'shown' &&
              !v.deleted &&
              !v.hidden &&
              !v.muted &&
              v.name !== session.name
          ),
    [shown, sinceAt, session.name]
  );
  const newRefs = useMemo(() => new Set(newList.map((v) => v.ref)), [newList]);
  useEffect(() => {
    if (!viewerAddress || !data || since?.who !== seenWho) return;
    let newest = 0;
    for (const r of [...data.rows, ...(adminData?.rows ?? [])])
      if (!r.earlier && r.postedAt > newest) newest = r.postedAt;
    if (newest) markCommentsSeen(viewerAddress, target.postKey, newest);
  }, [viewerAddress, data, adminData, since, seenWho, target.postKey]);

  // Going between replies and what they answer, and through what is new.
  const scopeRef = useRef<HTMLDivElement | null>(null);
  const replyMap = useMemo(
    () => repliesByComment([...(threads ?? []), ...(earlierThreads ?? [])]),
    [threads, earlierThreads]
  );
  const nav = useCommentNavValue(scopeRef, replyMap);
  // Branches hidden with their "N replies"; going to a comment in one shows it first.
  const folds = useReplyFolds();
  const parents = useMemo(
    () => treeParents([...(trees ?? []), ...(earlierTrees ?? [])]),
    [trees, earlierTrees]
  );
  const goAfterShowing = useRef<string | null>(null);
  useEffect(() => {
    const ref = goAfterShowing.current;
    if (!ref) return;
    goAfterShowing.current = null;
    nav.goTo(ref);
  });
  const [newAt, setNewAt] = useState(-1);
  const nextNew = () => {
    if (!newList.length) return;
    const at = newAt + 1 < newList.length ? newAt + 1 : 0;
    setNewAt(at);
    const ref = newList[at].ref;
    if (folds.reveal(ancestorsOf(parents, ref))) goAfterShowing.current = ref;
    else nav.goTo(ref);
  };
  const pickOrder = (next: CommentOrder) => {
    chooseOrder(next);
    setNewAt(-1);
  };
  // Show more: once the next comments are in, focus goes to the first of them
  // (the button may have gone with the last page).
  // Opened from a comment's link (a reply alert, Home's replies): go to that comment once it shows.
  const location = useLocation();
  const reduced = useReducedMotion();
  const linked = commentOfState(location.state);
  const wentTo = useRef<string | null>(null);
  // A link to an earlier nomination's comment opens their fold.
  const linkedEarlier = Boolean(
    linked && merged?.rows.some((r) => r.earlier && r.identifier === linked)
  );
  if (linkedEarlier && earlierLimit === 0 && wentTo.current !== linked)
    setEarlierLimit(COMMENTS_PAGE);
  useEffect(() => {
    if (!linked || wentTo.current === linked || !threads) return;
    const target = [...document.querySelectorAll<HTMLElement>('[data-comment]')].find(
      (el) => el.dataset.comment === linked
    );
    if (!target) {
      // In a branch someone hid: shown, then gone to on the next pass.
      const view = [
        ...shown,
        ...(earlierThreads ?? []).flatMap((t) => [t.comment, ...t.replies]),
      ].find((v) => v.identifier === linked);
      if (view) folds.reveal(ancestorsOf(parents, view.ref));
      return;
    }
    wentTo.current = linked;
    goToComment(target, reduced);
  }, [linked, threads, earlierThreads, reduced, shown, folds, parents]);

  const shownBefore = useRef<Set<string> | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  useEffect(() => {
    const before = shownBefore.current;
    // A failed read lets Show more be pressed again.
    if (before && query.isError && !query.data) shownBefore.current = null;
    if (!before || !query.data || !threads) return;
    shownBefore.current = null;
    const fresh = topLevel.find((v) => !before.has(v.ref));
    const target = fresh
      ? document.querySelector<HTMLElement>(`[data-comment="${fresh.identifier}"]`)
      : listRef.current;
    if (target) focusElement(target);
  }, [threads, topLevel, query.data, query.isError]);
  const showMore = () => {
    // Stays enabled while it reads (a disabled button would drop focus); a second press waits.
    if (shownBefore.current) return;
    shownBefore.current = new Set(topLevel.map((v) => v.ref));
    setLimit((n) => n + COMMENTS_PAGE);
  };

  useEffect(() => {
    if (!merged || !data) return;
    const loaded = new Map<string, CommentRecord>();
    for (const [ref, body] of merged.bodies) if (body.status === 'ok') loaded.set(ref, body.record);
    settleOptimistic(loaded, data.hides);
  }, [merged, data]);

  const [draft, setDraft] = useState('');
  const [draftError, setDraftError] = useState<string | null>(null);
  // The pictures of the comment being written, and of the reply or edit open under one.
  const draftImages = useDraftImages();
  const inlineImages = useDraftImages();
  const [draftAudience, setDraftAudience] = useState<CommentAudience>('public');
  // Only a Minter Admin picks; everyone else writes in public.
  const audienceOf = (picked: CommentAudience): CommentAudience =>
    adminWriter ? picked : 'public';
  const audienceHint = (audience: CommentAudience) =>
    audience === 'admins'
      ? `Encrypted to the ${plural(adminCount, 'Minter Admin')}, under your name ${session.name ?? ''}.`
      : `Public, under your name ${session.name ?? ''}.`;
  const [inline, setInline] = useState<Inline | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [said, setSaid] = useState('');
  const openDialog = (next: Dialog) => {
    setDialog(next);
    setDialogOpen(true);
  };
  const closeDialog = () => setDialogOpen(false);

  // False when the text can't go: the field then takes focus, and its description says why.
  const submitDraft = (event: FormEvent) => {
    event.preventDefault();
    const problem =
      commentTextProblems(draft, draftImages.count)[0] ?? draftImagesProblem(draftImages);
    const images = draftImages.inputs();
    setDraftError(problem ?? null);
    if (problem || !images) return false;
    openDialog({
      kind: 'publish',
      mode: 'post',
      text: draft,
      images,
      about: null,
      audience: audienceOf(draftAudience),
    });
    return true;
  };
  const submitInline = (event: FormEvent) => {
    event.preventDefault();
    if (!inline) return true;
    const problem =
      commentTextProblems(inline.text, inlineImages.count)[0] ?? draftImagesProblem(inlineImages);
    const images = inlineImages.inputs();
    if (problem || !images) {
      setInline({ ...inline, error: problem ?? null });
      return false;
    }
    setInline({ ...inline, error: null });
    openDialog({
      kind: 'publish',
      mode: inline.mode,
      text: inline.text,
      images,
      about: inline.comment,
      // An edit keeps its comment's kind.
      audience:
        inline.mode === 'edit'
          ? inline.comment.adminOnly
            ? 'admins'
            : 'public'
          : audienceOf(inline.audience),
    });
    return true;
  };
  // Cancel on a reply or an edit: back to the comment it was about (the editor goes away).
  const cancelInline = () => {
    if (inline)
      document.querySelector<HTMLElement>(`[data-comment="${inline.comment.identifier}"]`)?.focus();
    setInline(null);
    inlineImages.reset();
  };

  const publishNow = (onStage: (stage: WriteStage) => void) => {
    if (!dialog || dialog.kind !== 'publish' || !signer)
      return Promise.resolve({
        outcome: { status: 'blocked' as const, reason: 'Sign in to Hub first.' },
        identifier: '',
      });
    if (dialog.mode === 'edit' && dialog.about) {
      const c = dialog.about;
      // A reply keeps its marker (data/replyMarkers.ts): one for the Minter Admins only when
      // it answers another one of theirs, as when it was posted.
      const parent = c.replyToRef
        ? [...(threads ?? []), ...(earlierThreads ?? [])]
            .flatMap((t) => [t.comment, ...t.replies])
            .find((v) => v.ref === c.replyToRef)
        : null;
      const ref = {
        name: c.name,
        identifier: c.identifier,
        key: c.key,
        replyTo: c.replyTo,
        replyToName: c.adminOnly && !parent?.adminOnly ? null : c.replyToName,
      };
      if (c.adminOnly) {
        if (!adminWriter)
          return Promise.resolve({
            outcome: {
              status: 'blocked' as const,
              reason: 'Only Minter Admins can edit a comment for the Minter Admins.',
            },
            identifier: '',
          });
        return editAdminComment(adminWriter, ref, dialog.text, onStage, dialog.images);
      }
      return editComment(signer, ref, dialog.text, onStage, dialog.images);
    }
    if (dialog.audience === 'admins' && adminWriter)
      return postAdminComment(
        adminWriter,
        {
          key: target.postKey,
          text: dialog.text,
          images: dialog.images,
          replyTo: dialog.mode === 'reply' ? dialog.about?.identifier : null,
          // Its author hears of it only when it answers another comment for the Minter Admins.
          replyToName:
            dialog.mode === 'reply' && dialog.about?.adminOnly ? dialog.about.name : null,
        },
        onStage
      );
    if (!author)
      return Promise.resolve({
        outcome: {
          status: 'blocked' as const,
          reason: 'Commenting needs a registered name on your account.',
        },
        identifier: '',
      });
    return postComment(
      author,
      {
        key: target.postKey,
        text: dialog.text,
        images: dialog.images,
        replyTo: dialog.mode === 'reply' ? dialog.about?.identifier : null,
        replyToName: dialog.mode === 'reply' ? dialog.about?.name : null,
      },
      onStage
    );
  };

  // A comment or reply just published: the list goes to it once the dialog closes.
  const sent = useRef<string | null>(null);
  const publish = (onStage: (stage: WriteStage) => void) =>
    publishNow(onStage).then((result) => {
      if (dialog?.kind === 'publish' && dialog.mode !== 'edit' && result.outcome.status === 'sent')
        sent.current = result.identifier || null;
      return result;
    });
  const goToSent = () => {
    const identifier = sent.current;
    sent.current = null;
    if (!identifier) return null;
    const element =
      [...(scopeRef.current?.querySelectorAll<HTMLElement>('[data-comment]') ?? [])].find(
        (el) => el.dataset.comment === identifier
      ) ?? null;
    if (element) goToComment(element, reduced);
    return element;
  };

  // After a dialog, focus goes to the comment it was about (its menu item is gone).
  const about = dialog && dialog.kind !== 'publish' ? dialog.comment : dialog?.about;
  const returnFocus = () =>
    about ? document.querySelector<HTMLElement>(`[data-comment="${about.identifier}"]`) : null;

  // A reply to one for the Minter Admins is one too; otherwise a Minter Admin picks.
  const startReply = (c: CommentView) => {
    // Its replies show, so the new one can be gone to once sent.
    folds.reveal([c.ref]);
    inlineImages.reset();
    setInline({
      mode: 'reply',
      comment: c,
      text: '',
      error: null,
      audience: c.adminOnly ? 'admins' : 'public',
    });
  };
  const itemHandlers = {
    answers,
    onEdit: (c: CommentView) => {
      // An edit starts with the comment's own pictures.
      inlineImages.reset(c.images ?? []);
      setInline({
        mode: 'edit',
        comment: c,
        text: c.text,
        error: null,
        audience: c.adminOnly ? 'admins' : 'public',
      });
    },
    onDelete: (c: CommentView) => openDialog({ kind: 'delete', comment: c }),
    onHide: (c: CommentView, hide: boolean) => openDialog({ kind: 'hide', comment: c, hide }),
    onMute: (name: string, mute: boolean) => {
      setMuted(name, mute);
      setSaid(mute ? `Muted ${name} on this device.` : `Unmuted ${name}.`);
    },
  };

  const editorFor = (c: CommentView) =>
    inline && inline.mode === 'edit' && inline.comment.ref === c.ref ? (
      <Composer
        label="Edit your comment"
        value={inline.text}
        error={inline.error}
        onChange={(text) => setInline({ ...inline, text })}
        onSubmit={submitInline}
        onCancel={cancelInline}
        submitLabel="Save"
        autoFocus
        images={{
          draft: inlineImages,
          owner: { name: c.name, adminOnly: Boolean(c.adminOnly), viewer: viewer.address },
        }}
      />
    ) : undefined;

  // Listed, not read yet: this round's (`earlier` false) or the earlier nominations'.
  const unreadOf = (earlier: boolean) => {
    if (!data) return 0;
    const locked = adminData?.lockedRefs;
    const pick = (r: { earlier?: unknown }) => Boolean(r.earlier) === earlier;
    return (
      data.rows.filter((r) => pick(r) && !data.bodies.has(r.ref)).length +
      (adminData
        ? adminData.rows.filter(
            (r) => pick(r) && !adminData.bodies.has(r.ref) && !locked?.has(r.ref)
          ).length
        : 0)
    );
  };

  let list;
  if (!data && query.isError) {
    list = (
      <ErrorState
        compact
        title="Couldn’t load the comments."
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  } else if (!data || !threads) {
    list = <ListSkeleton count={2} label="Loading comments" />;
  } else if (!threads.length) {
    list = (
      <Typography variant="body2" color="text.secondary">
        {earlierCount ? 'No comments on this nomination yet.' : 'No comments yet.'}
      </Typography>
    );
  } else {
    const now = Date.now();
    const lockedCount = adminData?.locked ?? 0;
    const unread = unreadOf(false);
    // The reply being written goes right under the comment it answers.
    const replyBox = (c: CommentView, nested: boolean) =>
      inline?.mode === 'reply' && inline.comment.ref === c.ref ? (
        <ReplyComposerBox nested={nested}>
          <Composer
            label={`Reply to ${inline.comment.name}`}
            value={inline.text}
            error={inline.error}
            onChange={(text) => setInline({ ...inline, text })}
            onSubmit={submitInline}
            onCancel={cancelInline}
            submitLabel="Post reply"
            autoFocus
            images={{ draft: inlineImages }}
            hint={audienceHint(audienceOf(inline.audience))}
            audience={
              adminWriter
                ? {
                    value: inline.audience,
                    onChange: (audience) => setInline({ ...inline, audience }),
                    fixed: Boolean(inline.comment.adminOnly),
                  }
                : undefined
            }
          />
        </ReplyComposerBox>
      ) : undefined;
    const item = ({ comment: c, level, quote, fold, children }: TreeItem, replyLinks = false) => (
      <CommentItem
        key={c.ref}
        comment={c}
        viewer={viewer}
        now={now}
        isReply={level > 0}
        quote={quote}
        fold={fold ?? undefined}
        replyLinks={replyLinks}
        isNew={newRefs.has(c.ref)}
        editor={editorFor(c)}
        composer={replyBox(c, level > 0)}
        onReply={author ? startReply : undefined}
        {...itemHandlers}
      >
        {children}
      </CommentItem>
    );
    const moreButton =
      unread > 0 ? (
        <Box>
          <Button variant="outlined" onClick={showMore} sx={{ minHeight: 44 }}>
            {`${order === 'oldest' ? 'Show earlier comments' : 'Show more comments'} (${formatCount(unread)})`}
          </Button>
        </Box>
      ) : null;
    list = (
      <>
        {shown.length > 1 || newList.length ? (
          <CommentsToolbar
            order={order}
            onOrder={pickOrder}
            newCount={newList.length}
            newAt={newAt}
            onNextNew={nextNew}
          />
        ) : null}
        {/* Oldest first reads on from the top: the earlier ones come in above. */}
        {order === 'oldest' ? moreButton : null}
        <Box
          component="ul"
          ref={listRef}
          aria-label={`Comments on ${label}, ${ORDER_DESCRIPTION[order]}`}
          sx={{ listStyle: 'none', m: 0, p: 0, display: 'flex', flexDirection: 'column', gap: 1 }}
        >
          {flat
            ? flat.map((c) =>
                item({ comment: c, level: 0, quote: true, fold: null, children: null }, true)
              )
            : (trees ?? []).map((tree) => (
                <CommentTree
                  key={tree.comment.ref}
                  node={tree}
                  folds={folds}
                  isNew={(ref) => newRefs.has(ref)}
                  item={(args) => item(args)}
                />
              ))}
        </Box>
        {data.truncated || adminData?.truncated ? <TruncatedNote what="the comments" /> : null}
        {lockedCount ? (
          <Typography variant="body2" color="text.secondary">
            {lockedText(lockedCount)}
          </Typography>
        ) : null}
        {order === 'oldest' ? null : moreButton}
      </>
    );
  }

  return (
    <Box
      id={id}
      ref={scopeRef}
      role="region"
      aria-label={`Comments on ${label}`}
      sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, pt: 0.5, minWidth: 0 }}
    >
      <CommentNavContext.Provider value={nav}>
        <Gate
          status={session.status}
          hasName={Boolean(session.name)}
          address={session.address}
          composer={
            <Composer
              label="Write a comment"
              value={draft}
              error={draftError}
              onChange={(text) => {
                setDraft(text);
                if (draftError) setDraftError(null);
              }}
              onSubmit={submitDraft}
              submitLabel="Post"
              images={{ draft: draftImages }}
              hint={audienceHint(audienceOf(draftAudience))}
              audience={
                adminWriter ? { value: draftAudience, onChange: setDraftAudience } : undefined
              }
            />
          }
        />
        {list}
        {data && threads && earlierCount ? (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}>
            <Box>
              <Button
                onClick={() => setEarlierLimit((n) => (n ? 0 : COMMENTS_PAGE))}
                aria-expanded={earlierLimit > 0}
                aria-controls={earlierLimit > 0 ? earlierId : undefined}
                startIcon={<HistoryOutlinedIcon />}
                endIcon={<ExpandChevron open={earlierLimit > 0} />}
                sx={{ minHeight: 44, ml: -1, textAlign: 'left' }}
              >
                Comments from previous nominations ({formatCount(earlierCount)})
              </Button>
            </Box>
            {earlierLimit > 0 ? (
              <Box
                id={earlierId}
                role="region"
                aria-label={`Comments from previous nominations: ${label}`}
                sx={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}
              >
                <Typography variant="body2" color="text.secondary">
                  Written on earlier nominations of the same person, each marked with which one.
                  They can be read here, not answered.
                </Typography>
                {data.earlierLimit < earlierLimit && !earlierThreads?.length ? (
                  <ListSkeleton count={2} label="Loading the earlier comments" />
                ) : (
                  <Box
                    component="ul"
                    aria-label={`Comments from previous nominations, newest first`}
                    sx={{
                      listStyle: 'none',
                      m: 0,
                      p: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 1,
                    }}
                  >
                    {(earlierTrees ?? []).map((tree) => (
                      <CommentTree
                        key={tree.comment.ref}
                        node={tree}
                        folds={folds}
                        item={({ comment: c, level, quote, fold, children }) => (
                          <CommentItem
                            key={c.ref}
                            comment={c}
                            viewer={viewer}
                            now={Date.now()}
                            isReply={level > 0}
                            quote={quote}
                            fold={fold ?? undefined}
                            editor={editorFor(c)}
                            {...itemHandlers}
                          >
                            {children}
                          </CommentItem>
                        )}
                      />
                    ))}
                  </Box>
                )}
                {unreadOf(true) > 0 && data.earlierLimit >= earlierLimit ? (
                  <Box>
                    <Button
                      variant="outlined"
                      onClick={() => setEarlierLimit((n) => n + COMMENTS_PAGE)}
                      sx={{ minHeight: 44 }}
                    >
                      Show more earlier comments ({formatCount(unreadOf(true))})
                    </Button>
                  </Box>
                ) : null}
              </Box>
            ) : null}
          </Box>
        ) : null}
      </CommentNavContext.Provider>
      <Box role="status" aria-live="polite" className="qmp-visually-hidden">
        {said}
      </Box>

      {dialog?.kind === 'publish' && signer ? (
        <PublishCommentDialog
          open={dialogOpen}
          onClose={closeDialog}
          mode={dialog.mode}
          text={dialog.text}
          images={dialog.images}
          name={dialog.mode === 'edit' && dialog.about ? dialog.about.name : (author?.name ?? '')}
          replyingTo={dialog.mode === 'reply' ? dialog.about?.name : null}
          adminsOnly={dialog.audience === 'admins' ? adminCount : null}
          publish={publish}
          returnFocus={returnFocus}
          focusAfterClose={goToSent}
          onSent={() => {
            // The choice of who reads it stays: a follow-up never goes public by surprise.
            if (dialog.mode === 'post') {
              setDraft('');
              draftImages.reset();
            } else {
              setInline(null);
              inlineImages.reset();
            }
          }}
        />
      ) : null}
      {dialog?.kind === 'delete' && signer ? (
        <DeleteCommentDialog
          open={dialogOpen}
          onClose={closeDialog}
          name={dialog.comment.name}
          adminsOnly={dialog.comment.adminOnly ? adminCount : null}
          returnFocus={returnFocus}
          publish={(onStage) => {
            const ref = {
              name: dialog.comment.name,
              identifier: dialog.comment.identifier,
              key: dialog.comment.key,
              replyTo: dialog.comment.replyTo,
            };
            if (!dialog.comment.adminOnly) return deleteComment(signer, ref, onStage);
            if (!adminWriter)
              return Promise.resolve({
                outcome: {
                  status: 'blocked' as const,
                  reason: 'Only Minter Admins can delete a comment for the Minter Admins.',
                },
                identifier: '',
              });
            return deleteAdminComment(adminWriter, ref, onStage);
          }}
        />
      ) : null}
      {dialog?.kind === 'hide' && author ? (
        <HideCommentDialog
          open={dialogOpen}
          onClose={closeDialog}
          hide={dialog.hide}
          author={dialog.comment.name}
          name={author.name}
          returnFocus={returnFocus}
          publish={(onStage) =>
            setCommentHidden(
              author,
              {
                name: dialog.comment.name,
                identifier: dialog.comment.identifier,
                key: dialog.comment.key,
              },
              dialog.hide,
              onStage
            )
          }
        />
      ) : null}
    </Box>
  );
}

function Gate({
  status,
  hasName,
  address,
  composer,
}: {
  status: ReturnType<typeof useSession>['status'];
  hasName: boolean;
  address: string;
  composer: ReactNode;
}) {
  if (status === 'ready' && hasName) return <>{composer}</>;
  if (status === 'ready') {
    return (
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          gap: 1,
          p: 1.5,
          border: 1,
          borderColor: 'divider',
          borderRadius: 1,
        }}
      >
        <Typography sx={{ fontWeight: 700 }}>Commenting needs a registered name</Typography>
        <Typography variant="body2" color="text.secondary">
          Comments are published on QDN under a name, so everyone can see who wrote them. A name is
          a short public name for your Qortal account; you register it once, in the Names app.
        </Typography>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
          <Button
            variant="outlined"
            endIcon={<OpenInNewOutlinedIcon />}
            onClick={() => void openQortalLink(NAMES_APP_LINK)}
            sx={{ minHeight: 44 }}
          >
            Register a name
          </Button>
          <Button
            onClick={() => {
              invalidate(`name:${address}`);
              void signIn();
            }}
            sx={{ minHeight: 44 }}
          >
            I’ve registered one
          </Button>
        </Box>
      </Box>
    );
  }
  if (status === 'signedOut' || status === 'error') {
    return (
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
        <Typography variant="body2" color="text.secondary">
          Sign in to comment.
        </Typography>
        <Button variant="outlined" onClick={() => void signIn()} sx={{ minHeight: 44 }}>
          Sign in
        </Button>
      </Box>
    );
  }
  if (status === 'outside') {
    return (
      <Typography variant="body2" color="text.secondary">
        Open {APP_NAME} in Qortal Hub to comment.
      </Typography>
    );
  }
  return null;
}

export function Composer({
  label,
  value,
  error,
  onChange,
  onSubmit,
  onCancel,
  submitLabel,
  hint,
  autoFocus,
  audience,
  images,
}: {
  label: string;
  value: string;
  error: string | null;
  onChange: (text: string) => void;
  /** False when the text can't go: focus then moves to the field. */
  onSubmit: (event: FormEvent) => boolean;
  onCancel?: () => void;
  submitLabel: string;
  hint?: string;
  autoFocus?: boolean;
  /**
   * A Minter Admin's choice of who can read it (none for anyone else); `fixed`
   * for a reply under a comment for the Minter Admins, which is one too.
   */
  audience?: {
    value: CommentAudience;
    onChange?: (audience: CommentAudience) => void;
    fixed?: boolean;
  };
  /** Its pictures (ComposerImages): none where comments can't have them (a poll's). */
  images?: { draft: DraftImages; owner?: ImageOwner };
}) {
  const field = useRef<HTMLTextAreaElement | null>(null);
  const audienceLabel = useId();
  const [dropping, setDropping] = useState(false);
  const draftImages = images?.draft;
  const imageFiles = (list: DataTransfer | null) =>
    [...(list?.files ?? [])].filter((f) => f.type.startsWith('image/') || f.type === '');
  // In an effect, not autoFocus: a menu that opened it (More → Edit) puts focus
  // back on its own button as it closes, after autoFocus has run.
  useEffect(() => {
    if (autoFocus) field.current?.focus();
  }, [autoFocus]);
  return (
    <Box
      component="form"
      noValidate
      onSubmit={(event: FormEvent) => {
        if (!onSubmit(event)) field.current?.focus();
      }}
      // Pictures dropped anywhere on the editor are added to it.
      onDragOver={(event: DragEvent) => {
        if (!draftImages || !event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        setDropping(true);
      }}
      onDragLeave={(event: DragEvent) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false);
      }}
      onDrop={(event: DragEvent) => {
        if (!draftImages) return;
        event.preventDefault();
        setDropping(false);
        draftImages.add(imageFiles(event.dataTransfer));
      }}
      sx={(theme) => ({
        display: 'flex',
        flexDirection: 'column',
        gap: 1,
        minWidth: 0,
        borderRadius: 1,
        outline: dropping ? `2px dashed ${theme.palette.primary.main}` : 'none',
        outlineOffset: 4,
      })}
    >
      <TextField
        label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        // A pasted screenshot (a picture and no text) is added as an image.
        onPaste={(event: ClipboardEvent<HTMLDivElement>) => {
          if (!draftImages) return;
          const files = imageFiles(event.clipboardData);
          if (!files.length || event.clipboardData.getData('text/plain')) return;
          event.preventDefault();
          draftImages.add(files);
        }}
        multiline
        minRows={2}
        maxRows={8}
        fullWidth
        inputRef={field}
        error={Boolean(error)}
        helperText={
          error ??
          `${hint ? `${hint} ` : ''}${formatCount(value.trim().length)} / ${formatCount(COMMENT_MAX)}`
        }
        slotProps={{ htmlInput: { maxLength: COMMENT_MAX } }}
      />
      {draftImages ? <ComposerImages draft={draftImages} owner={images?.owner} /> : null}
      {audience?.fixed ? (
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}
        >
          <LockOutlinedIcon aria-hidden sx={{ fontSize: 18 }} />
          For the Minter Admins only, like the comment it answers.
        </Typography>
      ) : audience ? (
        <Box>
          <Typography id={audienceLabel} variant="body2" sx={{ fontWeight: 600 }}>
            Who can read it
          </Typography>
          <RadioGroup
            row
            aria-labelledby={audienceLabel}
            value={audience.value}
            onChange={(e) => audience.onChange?.(e.target.value as CommentAudience)}
          >
            <FormControlLabel
              value="public"
              control={<Radio />}
              label="Everyone (public)"
              sx={{ minHeight: 44, mr: 3 }}
            />
            <FormControlLabel
              value="admins"
              control={<Radio />}
              label={
                <Box
                  component="span"
                  sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}
                >
                  <LockOutlinedIcon aria-hidden sx={{ fontSize: 18 }} />
                  Minter Admins only
                </Box>
              }
              sx={{ minHeight: 44 }}
            />
          </RadioGroup>
        </Box>
      ) : null}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 1 }}>
        {draftImages ? (
          <Box sx={{ mr: 'auto', ml: -1 }}>
            <AddImageButton draft={draftImages} />
          </Box>
        ) : null}
        {onCancel ? (
          <Button onClick={onCancel} sx={{ minHeight: 44 }}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" variant="contained" sx={{ minHeight: 44 }}>
          {submitLabel}
        </Button>
      </Box>
    </Box>
  );
}
