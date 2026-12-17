/**
 * Plain text with its links live, where they are written (Simon, 2026-12-17):
 * a `qortal://` link opens in a new Hub tab; a web link is copied, since
 * Q-Apps can't open web pages ("Copied: paste it in your browser", as in
 * Settings). Hub can't open some `qortal://` links (`use-group` join links):
 * those are copied instead, and it says so.
 *
 * Everything stays inline text inside its paragraph (no blocks, no
 * margins), so a long link wraps like the words around it and a folded
 * comment measures its lines as before. Each link is an `<a href>` (its
 * address can be copied from the context menu too); the click is the app's
 * own, before Core's q-apps.js would open a `qortal://` link in this tab or
 * drop a web one.
 */
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Link, Tooltip } from '@mui/material';
import CheckOutlinedIcon from '@mui/icons-material/CheckOutlined';
import ContentCopyOutlinedIcon from '@mui/icons-material/ContentCopyOutlined';
import OpenInNewOutlinedIcon from '@mui/icons-material/OpenInNewOutlined';
import { copyText, openQortalLink } from '../../utils/links';
import { splitLinks } from '../../utils/textLinks';

export function LinkedText({ text }: { text: string }) {
  const parts = useMemo(() => splitLinks(text), [text]);
  return (
    <>
      {parts.map((part, i) =>
        part.kind === 'qortal' ? (
          <TextLink key={i} kind="qortal" link={part.text} />
        ) : part.kind === 'web' ? (
          <TextLink key={i} kind="web" link={part.text} />
        ) : (
          part.text
        )
      )}
    </>
  );
}

type Said = null | 'copied' | 'copied-not-opened' | 'failed';

const SAID: Record<Exclude<Said, null>, string> = {
  copied: 'Copied: paste it in your browser',
  'copied-not-opened': 'Hub can’t open this link here. Copied instead',
  failed: 'Couldn’t copy the link',
};

const iconSx = {
  fontSize: '0.95em',
  ml: 0.25,
  verticalAlign: '-0.125em',
} as const;

/** Stops the browser (or Hub) acting on a link on its own: a middle click, or q-apps.js. */
function own(event: MouseEvent) {
  event.preventDefault();
  event.stopPropagation();
}

function TextLink({ kind, link }: { kind: 'qortal' | 'web'; link: string }) {
  const [said, setSaid] = useState<Said>(null);
  const [hover, setHover] = useState(false);
  // The status region comes with the first copy, empty, before what it says.
  const [armed, setArmed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );
  const say = (next: Said) => {
    setSaid(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaid(null), 2500);
  };
  const copy = async (opened: 'web' | 'not-opened') => {
    // Cleared first, so a second press is said again.
    setSaid(null);
    setArmed(true);
    const ok = await copyText(link);
    say(ok ? (opened === 'web' ? 'copied' : 'copied-not-opened') : 'failed');
  };
  const onClick = (event: MouseEvent) => {
    own(event);
    if (kind === 'web') {
      void copy('web');
      return;
    }
    void openQortalLink(link).then((opened) => {
      if (!opened) void copy('not-opened');
    });
  };
  const hint =
    kind === 'qortal' ? 'Opens in a new tab' : 'Copy link (web pages open outside Qortal)';
  const Icon =
    said === 'copied' || said === 'copied-not-opened'
      ? CheckOutlinedIcon
      : kind === 'qortal'
        ? OpenInNewOutlinedIcon
        : ContentCopyOutlinedIcon;
  return (
    <>
      <Tooltip
        title={said ? SAID[said] : hint}
        open={Boolean(said) || hover}
        onOpen={() => setHover(true)}
        onClose={() => setHover(false)}
        describeChild
      >
        <Link
          href={kind === 'web' && !/^https?:\/\//i.test(link) ? `https://${link}` : link}
          onClick={onClick}
          onAuxClick={own}
          underline="always"
          aria-label={`${link} ${kind === 'qortal' ? '(opens in a new tab)' : '(copies the link)'}`}
          data-link-kind={kind}
          sx={{ overflowWrap: 'anywhere', cursor: 'pointer' }}
        >
          {link}
          <Icon aria-hidden sx={iconSx} />
        </Link>
      </Tooltip>
      {/* Spoken once; emptied afterwards, which isn't announced. */}
      {armed ? (
        <span role="status" className="qmp-visually-hidden">
          {said ? `${SAID[said]}.` : ''}
        </span>
      ) : null}
    </>
  );
}
