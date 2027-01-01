import { apiAsset } from '../config';
import { colorOf, initial } from '../constants/players';

export interface AvatarData {
  userId: number;
  username: string;
  isBot?: boolean;
  avatarEmoji?: string | null;
  avatarColor?: string | null;
  // The picture itself, or its address on the server (in the game rooms)
  avatarImage?: string | null;
  // The look of the player's puppet in 3D (shared/puppet.ts). Only the games that show it tell it.
  puppet?: string | null;
}

interface AvatarProps {
  player: AvatarData;
  size?: number;
  className?: string;
}

// Profile picture: an own picture, an emoji, or the first letter on the player's colour
export default function Avatar({ player, size = 36, className = '' }: AvatarProps) {
  const background = colorOf(player);
  const content = player.avatarImage
    ? null
    : player.avatarEmoji || (player.isBot && player.userId < 0 ? '🤖' : initial(player.username));
  const isEmoji = !player.avatarImage && (!!player.avatarEmoji || (player.isBot && player.userId < 0));

  return (
    <span
      className={`avatar-img ${className}`}
      style={{
        width: size,
        height: size,
        fontSize: isEmoji ? size * 0.55 : size * 0.42,
        background: player.avatarImage ? `center / cover no-repeat url("${apiAsset(player.avatarImage)}")` : background,
      }}
      aria-hidden="true"
    >
      {content}
    </span>
  );
}
