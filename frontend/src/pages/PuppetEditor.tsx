import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { DEFAULT_LOOK, isLook, readLook, writeLook, type Look } from '../../../shared/puppet';
import { getMyProfile, type Profile } from '../api/profile';
import { AuthError } from '../api/request';
import Icon from '../components/Icon';
import Modal from '../components/Modal';
import { EDITOR_PARTS, surprise } from '../components/puppet/parts';
import PartPanel from '../components/puppet/PartPanel';
import { useAuth } from '../context/AuthContext';
import { usePageTitle } from '../hooks/usePageTitle';
import { useSaveProfile } from '../hooks/useSaveProfile';
import type { Workshop } from '../puppet/workshop';
import './PuppetEditor.css';

const KEY_TURN = 15;
const DEGREES_PER_PX = 0.63;

// A puppet that has not been saved waits in this tab, if the player leaves the page by accident
const draftKey = (userId: number) => `bowl-puppet-${userId}`;
function readDraft(userId: number): Look | null {
  try {
    const code = sessionStorage.getItem(draftKey(userId));
    return isLook(code) ? readLook(code) : null;
  } catch { return null; }
}
function keepDraft(userId: number, look: Look | null) {
  try {
    if (look) sessionStorage.setItem(draftKey(userId), writeLook(look));
    else sessionStorage.removeItem(draftKey(userId));
  } catch { /* private browsing */ }
}

// Photos are saved in another size (ProfileEditor)
async function isPhoto(picture: string | null, puppetSize: number): Promise<boolean> {
  if (!picture) return false;
  const image = new Image();
  image.src = picture;
  await image.decode().catch(() => {});
  return image.naturalWidth !== puppetSize;
}

// The page where the player makes their own puppet
export default function PuppetEditor() {
  usePageTitle('Your puppet');
  const { token, logout } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    getMyProfile(token)
      .then(data => { if (!cancelled) setProfile(data.profile); })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof AuthError) logout();
        else setError(err instanceof Error ? err.message : 'Something went wrong');
      });
    return () => { cancelled = true; };
    // Only when the page is opened: saving gives a new token
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (profile) return <Editor profile={profile} />;
  return <main className="puppet-page puppet-wait">{error ? <p className="alert alert-danger" role="alert">{error}</p> : <p className="muted">Loading…</p>}</main>;
}

function Editor({ profile }: { profile: Profile }) {
  const navigate = useNavigate();
  const save = useSaveProfile();
  const stage = useRef<HTMLCanvasElement>(null);
  const [workshop, setWorkshop] = useState<{ made: Workshop; pictureSize: number } | null>(null);
  const [look, setLook] = useState<Look>(() => readDraft(profile.id) ?? (profile.puppet ? readLook(profile.puppet) : DEFAULT_LOOK));
  const [open, setOpen] = useState(0);
  // How the player has turned the puppet, in degrees
  const [angle, setAngle] = useState(0);
  // The workshop is opened again when the device gives the graphics back
  const [round, setRound] = useState(0);
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState<'leave' | 'picture' | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const shown = useRef(look);
  const settled = useRef(look);
  const trying = useRef(0);
  const choices = useRef<HTMLDivElement>(null);
  const changed = writeLook(look) !== (profile.puppet ?? writeLook(DEFAULT_LOOK));

  // The 3D code is loaded only on this page
  useEffect(() => {
    let cancelled = false;
    let made: Workshop | null = null;
    const observer = new ResizeObserver(() => made?.resize());
    import('../puppet/workshop').then(({ createWorkshop, PICTURE_SIZE }) => {
      if (cancelled || !stage.current) return;
      made = createWorkshop(stage.current, () => setRound(r => r + 1));
      made.show(shown.current);
      observer.observe(stage.current);
      setWorkshop({ made, pictureSize: PICTURE_SIZE });
    }).catch((err: unknown) => {
      console.warn('The puppet cannot be shown on this device:', err);
      if (!cancelled) setFailed(true);
    });
    return () => {
      cancelled = true;
      observer.disconnect();
      cancelAnimationFrame(trying.current);
      made?.dispose();
      setWorkshop(null);
    };
  }, [round]);

  const change = useCallback((next: Partial<Look>) => {
    const all = { ...shown.current, ...next };
    cancelAnimationFrame(trying.current);
    trying.current = 0;
    shown.current = all;
    // A slider tells its value also when it is only touched
    if (writeLook(all) === writeLook(settled.current)) return;
    settled.current = all;
    setLook(all);
    keepDraft(profile.id, all);
    workshop?.made.show(all, { hop: true });
  }, [workshop, profile.id]);

  // While a slider moves, the puppet is made quickly, and once for each picture at most
  const tryOut = (next: Partial<Look>) => {
    shown.current = { ...shown.current, ...next };
    setLook(shown.current);
    if (!trying.current) trying.current = requestAnimationFrame(() => { trying.current = 0; workshop?.made.show(shown.current, { rough: true }); });
  };

  function leave() {
    keepDraft(profile.id, null);
    navigate('/profile');
  }

  async function finish(withPicture: boolean) {
    setAsking(null);
    setSaving(true);
    setError('');
    try {
      await save({ puppet: writeLook(look), ...(withPicture ? { avatarImage: workshop!.made.picture(look) } : {}) });
      leave();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Saving failed');
      setSaving(false);
    }
  }
  async function handleSave() {
    // A photo is not replaced without asking
    if (await isPhoto(profile.avatarImage, workshop!.pictureSize)) setAsking('picture');
    else void finish(true);
  }

  function turn(by: number) {
    workshop?.made.turn((by * Math.PI) / 180);
    setAngle(a => (((a + by + 180) % 360) + 360) % 360 - 180);
  }
  const from = useRef<number | null>(null);
  const turning = {
    onPointerDown(e: PointerEvent<HTMLCanvasElement>) { from.current = e.clientX; e.currentTarget.setPointerCapture(e.pointerId); },
    onPointerMove(e: PointerEvent) {
      if (from.current === null) return;
      turn((e.clientX - from.current) * DEGREES_PER_PX);
      from.current = e.clientX;
    },
    onPointerUp() { from.current = null; },
    onPointerCancel() { from.current = null; },
    onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      turn(e.key === 'ArrowLeft' ? -KEY_TURN : KEY_TURN);
    },
  };

  function openPart(i: number, tab: HTMLElement) {
    setOpen(i);
    choices.current!.scrollTop = 0;
    tab.scrollIntoView({ inline: 'center', block: 'nearest' });
  }

  return (
    <main className="puppet-page" style={{ '--puppet-back': look.background } as CSSProperties}>
      <section className="puppet-stage">
        <canvas
          ref={stage} tabIndex={0} role="slider" aria-label="Turn your puppet" aria-valuemin={-180} aria-valuemax={180} aria-valuenow={Math.round(angle)}
          {...turning}
        />
        <button type="button" className="back-link" onClick={() => (changed ? setAsking('leave') : leave())}><Icon name="back" size={18} />Profile</button>
        {failed && <p className="puppet-failed">The puppet needs 3D graphics, and this browser didn’t get them. Close other tabs and open this page again, or try another browser.</p>}
      </section>

      <section className="puppet-side" aria-label="The parts of your puppet">
        <h1>Your puppet</h1>
        <div className="puppet-tabs">
          {EDITOR_PARTS.map((part, i) => (
            <button key={part.name} type="button" aria-pressed={i === open} onClick={e => openPart(i, e.currentTarget)}>{part.name}</button>
          ))}
        </div>
        <div ref={choices} className="puppet-panel">
          <PartPanel key={open} part={EDITOR_PARTS[open]!} look={look} workshop={workshop?.made ?? null} onChange={change} onTry={tryOut} />
        </div>
        {error && <p className="alert alert-danger" role="alert">{error}</p>}
        <div className="puppet-foot">
          <button type="button" className="btn btn-secondary" onClick={() => change(surprise())} disabled={!workshop}>Surprise me</button>
          <button type="button" className="btn btn-secondary" onClick={() => change(DEFAULT_LOOK)} disabled={!workshop}>Start over</button>
          <button type="button" className="btn btn-primary" onClick={handleSave} disabled={!workshop || saving}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </section>

      <Modal open={asking === 'leave'} label="Leave without saving" onBackdrop={() => setAsking(null)}>
        <h2 className="sheet-title">Leave without saving?</h2>
        <p className="sheet-sub">The changes to your puppet will be lost.</p>
        <div className="sheet-actions">
          <button className="btn btn-primary btn-block" onClick={() => setAsking(null)}>Keep editing</button>
          <button className="btn btn-ghost btn-block" onClick={leave}>Leave</button>
        </div>
      </Modal>

      <Modal open={asking === 'picture'} label="Your profile picture" onBackdrop={() => setAsking(null)}>
        <h2 className="sheet-title">Use the puppet as your profile picture?</h2>
        <p className="sheet-sub">You have a photo there now.</p>
        <div className="sheet-actions">
          <button className="btn btn-primary btn-block" onClick={() => finish(true)}>Use the puppet</button>
          <button className="btn btn-secondary btn-block" onClick={() => finish(false)}>Keep my photo</button>
        </div>
      </Modal>
    </main>
  );
}
