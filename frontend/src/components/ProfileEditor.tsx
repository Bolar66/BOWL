import { useRef, useState } from 'react';
import Modal from './Modal';
import { colorOf } from '../constants/players';
import Avatar from './Avatar';
import type { Profile, ProfileChanges } from '../api/profile';

const EMOJIS = ['😎', '🦊', '🐼', '🐸', '🦁', '🐙', '🦄', '🐯', '🤖', '👾', '🔥', '⚡', '🍕', '🎯', '👑', '🌵'];
const COLORS = ['#D4FF3A', '#7DD3FC', '#F9A8D4', '#FDBA74', '#A7F3D0', '#C4B5FD', '#FDE68A', '#FCA5A5'];
const IMAGE_SIZE = 160;
const BANNER_WIDTH = 1200;
const BANNER_HEIGHT = 400;
const MAX_BANNER_LENGTH = 390_000;
const BIO_MAX = 80;

interface ProfileEditorProps {
  open: boolean;
  profile: Profile;
  onClose: () => void;
  onSave: (changes: ProfileChanges) => Promise<void>;
}

// The pictures are saved as JPEG, which has no transparency: without a background a sticker or a logo would get a black one
function canvasOf(width: number, height: number, background: string) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);
  return { canvas, ctx };
}

// Shrinks the chosen picture to a square, so that it fits in the database and loads quickly
async function resizeImage(file: File, background: string): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const { canvas, ctx } = canvasOf(IMAGE_SIZE, IMAGE_SIZE, background);
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, IMAGE_SIZE, IMAGE_SIZE);
  return canvas.toDataURL('image/jpeg', 0.82);
}

// The cover picture is cropped from the middle to 3:1. The quality is lowered if needed, so that the picture
// fits the size limit.
async function resizeBanner(file: File, background: string): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const ratio = BANNER_WIDTH / BANNER_HEIGHT;
  const srcW = Math.min(bitmap.width, bitmap.height * ratio);
  const srcH = srcW / ratio;
  const { canvas, ctx } = canvasOf(BANNER_WIDTH, BANNER_HEIGHT, background);
  ctx.drawImage(bitmap, (bitmap.width - srcW) / 2, (bitmap.height - srcH) / 2, srcW, srcH, 0, 0, BANNER_WIDTH, BANNER_HEIGHT);
  for (const quality of [0.8, 0.7, 0.6, 0.5, 0.4]) {
    const url = canvas.toDataURL('image/jpeg', quality);
    if (url.length <= MAX_BANNER_LENGTH) return url;
  }
  throw new Error('too large');
}

export default function ProfileEditor({ open, profile, onClose, onSave }: ProfileEditorProps) {
  const [username, setUsername] = useState(profile.username);
  const [emoji, setEmoji] = useState<string | null>(profile.avatarEmoji);
  const [color, setColor] = useState<string | null>(profile.avatarColor);
  const [image, setImage] = useState<string | null>(profile.avatarImage);
  // An address that waits for confirmation is shown too, so that a mistake in it can be corrected
  const knownEmail = profile.pendingEmail ?? profile.email ?? '';
  const [email, setEmail] = useState(knownEmail);
  const [bio, setBio] = useState(profile.bio ?? '');
  const [banner, setBanner] = useState<string | null>(profile.bannerImage);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  // Changing the e-mail address needs the current password, so that a login alone is not enough to take over
  // the account
  const newEmail = email.trim().toLowerCase();
  const emailChanged = newEmail !== knownEmail;
  // Going back to the address in use needs nothing
  const needsPassword = emailChanged && newEmail !== (profile.email ?? '') && !profile.isGuest;
  const fileInput = useRef<HTMLInputElement>(null);
  const bannerInput = useRef<HTMLInputElement>(null);

  const preview = { userId: profile.id, username: username || profile.username, avatarEmoji: emoji, avatarColor: color, avatarImage: image };

  // The form is filled in again every time the dialog opens
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setUsername(profile.username);
      setEmoji(profile.avatarEmoji);
      setColor(profile.avatarColor);
      setImage(profile.avatarImage);
      setEmail(knownEmail);
      setBio(profile.bio ?? '');
      setBanner(profile.bannerImage);
      setCurrentPassword('');
      setError('');
    }
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setImage(await resizeImage(file, colorOf(preview)));
      setError('');
    } catch {
      setError('The picture could not be read. Try another one.');
    }
  }

  async function handleBannerFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setBanner(await resizeBanner(file, colorOf(preview)));
      setError('');
    } catch {
      setError('The cover picture could not be used. Try another one.');
    }
  }

  async function handleSave() {
    setSaving(true);
    setError('');
    try {
      await onSave({
        username: username.trim(), avatarEmoji: emoji, avatarColor: color, avatarImage: image,
        bio: bio.trim() || null, bannerImage: banner, ...(emailChanged ? { email: newEmail || null } : {}), ...(needsPassword ? { currentPassword } : {}),
      });
      setCurrentPassword('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Saving failed');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} label="Edit profile" onBackdrop={onClose}>
      <h2 className="sheet-title">Edit profile</h2>

      <div className="editor-banner">
        <div
          className="profile-banner"
          style={banner ? { backgroundImage: `url(${banner})` } : { backgroundColor: colorOf(preview) }}
          aria-hidden="true"
        />
        <div className="editor-banner-actions">
          <button className="btn btn-secondary btn-sm" onClick={() => bannerInput.current?.click()}>
            {banner ? 'Change cover picture' : 'Add a cover picture'}
          </button>
          {banner && <button className="btn btn-ghost btn-sm" onClick={() => setBanner(null)}>Remove</button>}
          <input ref={bannerInput} type="file" accept="image/*" hidden onChange={handleBannerFile} />
        </div>
      </div>

      <div className="editor-preview">
        <Avatar player={preview} size={88} />
        <div className="editor-photo-actions">
          <button className="btn btn-secondary btn-sm" onClick={() => fileInput.current?.click()}>
            {image ? 'Change picture' : 'Upload a picture'}
          </button>
          {image && <button className="btn btn-ghost btn-sm" onClick={() => setImage(null)}>Remove picture</button>}
          <input ref={fileInput} type="file" accept="image/*" hidden onChange={handleFile} />
        </div>
      </div>

      <label className="field">
        <span className="field-label">Username</span>
        <input className="input" maxLength={20} value={username} onChange={(e) => setUsername(e.target.value)} />
      </label>

      <label className="field">
        <span className="field-label">Bio <span className="faint">(friends see this, {bio.length}/{BIO_MAX})</span></span>
        <input className="input" maxLength={BIO_MAX} placeholder="Rock never lets you down" value={bio} onChange={(e) => setBio(e.target.value)} />
      </label>

      <label className="field">
        <span className="field-label">Email <span className="faint">(for resetting your password, not shown to others)</span></span>
        <input className="input" type="email" autoComplete="email" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        {profile.pendingEmail && !emailChanged && <span className="faint">Waiting for you to open the confirmation link.{profile.email && ` Until then ${profile.email} stays in use.`}</span>}
        {emailChanged && newEmail && newEmail !== profile.email && <span className="faint">The new address is taken into use when you open the confirmation link we send to it.</span>}
      </label>

      {needsPassword && (
        <label className="field">
          <span className="field-label">Current password <span className="faint">(needed for changing the email)</span></span>
          <input className="input" type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
        </label>
      )}

      <div className="field">
        <span className="field-label">Emoji {image && <span className="faint">(shown when you have no picture)</span>}</span>
        <div className="emoji-grid">
          <button className={`emoji-opt ${emoji === null ? 'active' : ''}`} onClick={() => setEmoji(null)} aria-label="First letter">
            {(username || profile.username).charAt(0).toUpperCase()}
          </button>
          {EMOJIS.map(e => (
            <button key={e} className={`emoji-opt ${emoji === e ? 'active' : ''}`} onClick={() => setEmoji(e)} aria-label={e}>
              {e}
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <span className="field-label">Background colour</span>
        <div className="color-row">
          {COLORS.map(c => (
            <button
              key={c}
              className={`color-opt ${color === c ? 'active' : ''}`}
              style={{ background: c }}
              onClick={() => setColor(c)}
              aria-label={`Colour ${c}`}
            />
          ))}
        </div>
      </div>

      {error && <p className="alert alert-danger" role="alert">{error}</p>}

      <div className="sheet-actions">
        <button className="btn btn-primary btn-block" onClick={handleSave} disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button className="btn btn-ghost btn-block" onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
}
