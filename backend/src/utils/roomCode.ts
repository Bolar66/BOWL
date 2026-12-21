import { randomInt } from 'crypto';

// No easily confused characters: no O, 0, I or 1. The code is drawn with a cryptographic random number:
// Math.random() can be predicted from earlier results, which would let someone guess the next room codes and
// join other people's rooms.
const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += CHARS[randomInt(CHARS.length)];
  }
  return code;
}
