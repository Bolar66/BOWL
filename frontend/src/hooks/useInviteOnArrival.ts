import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { inviteFriend } from '../api/friends';
import { useAuth } from '../context/AuthContext';

// The way to a new room with a friend to invite there (InviteToGameSheet)
export const withInvite = (friendId: number) => ({ state: { inviteFriendId: friendId } });

// The friend is invited when you are in the room yourself, because the server checks it. The state is cleared at once, so
// that the invite is not sent again e.g. on a page reload.
export function useInviteOnArrival(roomCode: string | undefined, inRoom: boolean) {
  const { token } = useAuth();
  const navigate = useNavigate();
  const { pathname, state } = useLocation();
  const friendId = (state as { inviteFriendId?: number } | null)?.inviteFriendId;
  useEffect(() => {
    if (!friendId || !inRoom || !token || !roomCode) return;
    navigate(pathname, { replace: true, state: null });
    inviteFriend(token, friendId, roomCode).catch(err => console.warn('The invite failed', err));
  }, [friendId, inRoom, token, roomCode, navigate, pathname]);
}
