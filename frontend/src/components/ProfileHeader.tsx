import type { ReactNode } from 'react';
import Avatar from './Avatar';
import { colorOf } from '../constants/players';

interface ProfileHeaderProps {
  user: {
    id: number;
    username: string;
    avatarEmoji: string | null;
    avatarColor: string | null;
    avatarImage: string | null;
    bannerImage?: string | null;
    bio?: string | null;
  };
  badge?: ReactNode;
  children?: ReactNode;
}

// The top of a profile: cover picture (or a band in the player's own colour), profile picture, name and bio
export default function ProfileHeader({ user, badge, children }: ProfileHeaderProps) {
  const player = { userId: user.id, username: user.username, avatarEmoji: user.avatarEmoji, avatarColor: user.avatarColor, avatarImage: user.avatarImage };
  return (
    <section className="profile-header">
      <div
        className="profile-banner"
        style={user.bannerImage ? { backgroundImage: `url(${user.bannerImage})` } : { backgroundColor: colorOf(player) }}
        aria-hidden="true"
      />
      <div className="profile-header-body">
        <div className="profile-header-avatar">
          <Avatar player={player} size={96} />
        </div>
        <h1>{user.username}</h1>
        {badge}
        {user.bio && <p className="profile-bio">{user.bio}</p>}
        {children}
      </div>
    </section>
  );
}
