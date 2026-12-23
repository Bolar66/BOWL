import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Profile } from '../../src/api/profile';
import PendingEmail from '../../src/components/PendingEmail';
import ProfileEditor from '../../src/components/ProfileEditor';

const api = vi.hoisted(() => ({ resendVerification: vi.fn() }));
vi.mock('../../src/api/profile', () => api);

const button = (name: string) => screen.getByRole('button', { name });
const press = (name: string) => act(async () => { fireEvent.click(button(name)); });

describe('an address that waits for confirmation', () => {
  beforeEach(() => { api.resendVerification.mockReset().mockResolvedValue({ ok: true }); });

  it('the link can be sent again once, and a refusal tells why', async () => {
    render(<PendingEmail email="ville@example.com" token="t" onChange={vi.fn()} onLogout={vi.fn()} />);
    api.resendVerification.mockRejectedValueOnce(new Error('Wait a minute'));
    await press('Send again');
    expect(screen.getByRole('alert')).toHaveTextContent('Wait a minute');
    await press('Send again');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('A new link is on its way to ville@example.com');
    expect(button('Sent')).toBeDisabled();
  });

  const profile = { id: 1, username: 'Ville', isGuest: false, email: null, pendingEmail: 'ville@example.con', bio: null } as Profile;
  const open = (changes: Partial<Profile> = {}) => {
    const onSave = vi.fn(async () => {});
    render(<ProfileEditor open profile={{ ...profile, ...changes }} onClose={vi.fn()} onSave={onSave} />);
    return onSave;
  };
  const type = (text: string) => fireEvent.change(screen.getByRole('textbox', { name: /^Email/ }), { target: { value: text } });
  const password = () => screen.queryByLabelText(/^Current password/);

  it('is in the form for correcting, and stays waiting when something else is changed', async () => {
    const onSave = open();
    expect(screen.getByRole('textbox', { name: /^Email/ })).toHaveValue('ville@example.con');
    expect(password()).toBeNull();
    await press('Save');
    expect(onSave).toHaveBeenCalledWith(expect.not.objectContaining({ email: expect.anything() }));
  });

  it('a corrected address needs the password, giving up the waiting one does not', async () => {
    const onSave = open();
    type('ville@example.com');
    fireEvent.change(password()!, { target: { value: 'secret' } });
    await press('Save');
    expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ email: 'ville@example.com', currentPassword: 'secret' }));
    type('');
    expect(password()).toBeNull();
    await press('Save');
    expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ email: null }));
  });
});
