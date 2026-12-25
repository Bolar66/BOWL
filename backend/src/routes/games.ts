import { Router, Response } from 'express';
import { authenticateToken, AuthRequest } from '../middleware/auth';
import { createGameRow, getLatestGameByRoomCode } from '../db/gameQueries';
import { rateLimit } from '../middleware/rateLimit';
import { roomNotFound } from '../realtime/joinGuard';
import { parseRoomCode } from '../utils/validation';
import { rooms as knockoutRooms } from '../games/knockout/rooms';
import { getRoom, getRoomJoinError } from '../games/kpsl/rooms';
import { allowRoomCreation, TOO_MANY_ROOMS_MESSAGE } from '../realtime/createGuard';

const router = Router();

// Against mass creation of rooms: per IP address here, and per user in realtime/createGuard.ts
const createLimit = rateLimit({ name: 'room-create', windowMs: 10 * 60 * 1000, max: 30, message: TOO_MANY_ROOMS_MESSAGE });
// Against guessing room codes (there are only about a million)
const joinLimit = rateLimit({ name: 'room-join', windowMs: 60 * 1000, max: 30, message: 'Too many attempts to join. Wait a moment.' });

// Create a room
router.post('/', createLimit, authenticateToken, async (req: AuthRequest, res: Response) => {
  const { mode, winsRequired } = req.body ?? {};

  if (!mode || !['classic', 'extended'].includes(mode)) {
    return res.status(400).json({ error: 'The mode is required (classic or extended)' });
  }
  if (!Number.isInteger(winsRequired) || winsRequired < 1 || winsRequired > 10) {
    return res.status(400).json({ error: 'The number of wins must be 1–10' });
  }
  if (!allowRoomCreation(req.userId!)) return res.status(429).json({ error: TOO_MANY_ROOMS_MESSAGE });

  try {
    // The host joins as a player automatically. The code of a knockout cup is typed in the same field, so it must not be one.
    const { id, roomCode } = await createGameRow(mode, winsRequired, req.userId!, [req.userId!], code => knockoutRooms.has(code));
    res.status(201).json({ game: { id, room_code: roomCode, mode, wins_required: winsRequired, status: 'lobby' } });
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

// Join a room
router.post('/:roomCode/join', joinLimit, authenticateToken, async (req: AuthRequest, res: Response) => {
  const roomCode = parseRoomCode(req.params.roomCode);
  if (!roomCode) return res.status(404).json({ error: roomNotFound('Rock Paper Scissors') });

  // A knockout cup is joined with its code in the same place, and it has a room of its own kind
  if (!getRoom(roomCode) && knockoutRooms.has(roomCode)) return res.json({ roomCode, knockout: true });

  try {
    const game = await getLatestGameByRoomCode(roomCode);
    if (!game) {
      return res.status(404).json({ error: roomNotFound('Rock Paper Scissors') });
    }

    // The state of a running room is in the server's memory (games/kpsl), and it decides whether joining is
    // possible. If the room is not in memory, the state in the database decides.
    const joinError = getRoomJoinError(roomCode, req.userId!);
    if (joinError) {
      return res.status(400).json({ error: joinError });
    }
    if (joinError === undefined && game.status !== 'lobby') {
      return res.status(400).json({ error: 'This game has already ended' });
    }

    // The players are saved when a game starts: the latest game of the room may be over already
    res.json({ gameId: game.id, roomCode });
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

export default router;