import Modal from './Modal';
import { updateAudioSettings } from '../constants/audioEngine';
import { useAudioSettings } from '../hooks/useAudioSettings';
import { sfx } from '../constants/sound';
import Icon from './Icon';

function Slider({ label, value, onChange, onRelease, disabled }: {
  label: string; value: number; onChange: (v: number) => void; onRelease?: () => void; disabled: boolean;
}) {
  return (
    <label className="volume-row">
      <span className="volume-label">{label}</span>
      <input
        className="volume-slider"
        type="range"
        min={0}
        max={100}
        step={1}
        value={Math.round(value * 100)}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        onPointerUp={onRelease}
        onKeyUp={onRelease}
        style={{ '--fill': `${Math.round(value * 100)}%` } as React.CSSProperties}
        aria-label={label}
      />
      <span className="volume-value">{Math.round(value * 100)}</span>
    </label>
  );
}

// Volume control: mute everything, music and effects separately. Only the trivia show has a host who speaks.
export default function AudioSettingsSheet({ open, onClose, host = false }: { open: boolean; onClose: () => void; host?: boolean }) {
  const settings = useAudioSettings();

  return (
    <Modal open={open} label="Sound" onBackdrop={onClose}>
      <h2 className="sheet-title">Sound</h2>

      <button
        className={`sound-toggle ${settings.muted ? '' : 'on'}`}
        role="switch"
        aria-checked={!settings.muted}
        onClick={() => updateAudioSettings({ muted: !settings.muted })}
      >
        <span className="sound-toggle-label"><Icon name={settings.muted ? 'soundOff' : 'sound'} size={22} />{settings.muted ? 'Sound off' : 'Sound on'}</span>
        <span className="switch"><span /></span>
      </button>

      <Slider
        label="Music"
        value={settings.music}
        disabled={settings.muted}
        onChange={(music) => updateAudioSettings({ music })}
      />
      <Slider
        label="Effects and crowd"
        value={settings.sfx}
        disabled={settings.muted}
        onChange={(v) => updateAudioSettings({ sfx: v })}
        // An example to hear after the change
        onRelease={() => sfx.pick()}
      />
      {host && (
        <Slider
          label="Voice of the host"
          value={settings.voice}
          disabled={settings.muted}
          onChange={(voice) => updateAudioSettings({ voice })}
        />
      )}

      <p className="sheet-sub" style={{ marginTop: 0 }}>
        {host ? 'The voice of the host is made with AI.' : 'Music: “Lofi again” (omfgdude) and “Kuia” (cinameng), CC0, OpenGameArt.org'}
      </p>
      <button className="btn btn-primary btn-block" onClick={onClose}>Done</button>
    </Modal>
  );
}
