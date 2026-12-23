import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { Profile } from '../../src/api/profile';
import ProfileEditor from '../../src/components/ProfileEditor';

const profile: Profile = {
  id: 1, username: 'Aino', isGuest: false, avatarEmoji: null, avatarColor: '#7DD3FC', avatarImage: null, email: null, pendingEmail: null,
  friendCode: null, bio: null, bannerImage: null, createdAt: '2026-12-01',
};

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it.each(['Upload a picture', 'Add a cover picture'])('gives a transparent picture the colour of the player as its background (%s)', async button => {
  const drawn: string[] = [];
  const ctx = { fillStyle: '', fillRect: () => { drawn.push(`background ${ctx.fillStyle}`); }, drawImage: () => { drawn.push('picture'); } };
  vi.stubGlobal('createImageBitmap', async () => ({ width: 300, height: 100 }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,AAAA');
  render(<ProfileEditor open profile={profile} onClose={() => {}} onSave={async () => {}} />);

  const input = screen.getByRole('button', { name: button }).parentElement!.querySelector('input[type=file]')!;
  fireEvent.change(input, { target: { files: [new File(['x'], 'sticker.png', { type: 'image/png' })] } });
  await waitFor(() => expect(drawn).toEqual(['background #7DD3FC', 'picture']));
});
