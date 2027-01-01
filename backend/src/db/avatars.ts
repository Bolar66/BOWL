import { createHash } from 'crypto';
import { logger } from '../utils/logger';
import { pool } from './pool';

// The profile picture of a player in the rooms of all the games. An own picture is about 12 kB, so the messages of a
// room carry only its address, and the browser fetches it once.

export interface Avatar {
  avatarEmoji: string | null;
  avatarColor: string | null;
  // The address of an own picture (picturePath)
  avatarImage: string | null;
  // The look of the player's puppet (shared/puppet.ts), for the games that show the players in 3D
  puppet: string | null;
}

export const NO_AVATAR: Avatar = { avatarEmoji: null, avatarColor: null, avatarImage: null, puppet: null };

// Made from the picture itself, so a new picture has a new address, and nobody can guess the address of a picture that
// they have not seen
const fingerprint = (image: string) => createHash('sha256').update(image).digest('hex').slice(0, 32);

export const picturePath = (userId: number, image: string) => `/api/pictures/${userId}/${fingerprint(image)}`;

// Fetched when a player joins a room. null = the database did not answer: the game goes on without the picture.
export async function getAvatar(userId: number): Promise<Avatar | null> {
  try {
    const { rows: [row] } = await pool.query('SELECT avatar_emoji, avatar_color, puppet, avatar_image FROM users WHERE id = $1', [userId]);
    if (!row) return NO_AVATAR;
    return {
      avatarEmoji: row.avatar_emoji ?? null,
      avatarColor: row.avatar_color ?? null,
      avatarImage: row.avatar_image ? picturePath(userId, row.avatar_image) : null,
      puppet: row.puppet ?? null,
    };
  } catch (err) {
    logger.error({ err }, 'fetching the profile picture failed');
    return null;
  }
}

// The picture behind an address. null = it has been changed or removed, or the account has been deleted.
export async function getPicture(userId: number, wanted: string): Promise<{ type: string; data: Buffer } | null> {
  const { rows: [row] } = await pool.query('SELECT avatar_image FROM users WHERE id = $1', [userId]);
  const image: string | null = row?.avatar_image ?? null;
  if (!image || fingerprint(image) !== wanted) return null;
  const [, type, base64] = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(image) ?? [];
  return type && base64 ? { type, data: Buffer.from(base64, 'base64') } : null;
}
