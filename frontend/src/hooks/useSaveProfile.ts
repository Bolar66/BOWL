import { useCallback } from 'react';
import { updateMyProfile, type Profile, type ProfileChanges } from '../api/profile';
import { useAuth } from '../context/AuthContext';

// Saves changes in the own profile. The username is part of the login token, so the new token is taken into use.
export function useSaveProfile(): (changes: ProfileChanges) => Promise<Profile> {
  const { token, setAuth } = useAuth();
  return useCallback(async changes => {
    const data = await updateMyProfile(token!, changes);
    const { id, username, avatarEmoji, avatarColor, avatarImage } = data.profile;
    setAuth(data.token, { id, username, avatarEmoji, avatarColor, avatarImage });
    return data.profile;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setAuth is a new function on every render, and does the same
  }, [token]);
}
