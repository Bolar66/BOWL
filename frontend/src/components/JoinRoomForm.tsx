import { useState } from 'react';

const ROOM_CODE_CHARS = /[^ABCDEFGHJKLMNPQRSTUVWXYZ23456789]/g;
const CODE_LENGTH = 4;

// Joining a friend's room with its code; the same form for both games
export default function JoinRoomForm({ onJoin, disabled = false, joining = false }: {
  onJoin: (code: string) => void; disabled?: boolean; joining?: boolean;
}) {
  const [code, setCode] = useState('');
  const complete = code.length === CODE_LENGTH;
  return (
    <section className="card join-card">
      <h2>Liity kaverin huoneeseen</h2>
      <form className="join-form" onSubmit={(e) => { e.preventDefault(); if (complete && !disabled) onJoin(code); }}>
        <input
          className="input code-input"
          placeholder="ABCD"
          maxLength={CODE_LENGTH}
          inputMode="text"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          aria-label="Huonekoodi"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(ROOM_CODE_CHARS, '').slice(0, CODE_LENGTH))}
        />
        <button className="btn btn-secondary" type="submit" disabled={disabled || !complete}>{joining ? 'Liitytään…' : 'Liity'}</button>
      </form>
    </section>
  );
}
