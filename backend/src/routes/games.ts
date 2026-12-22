import { Router, Response } from 'express';
import { pool } from '../db/pool';
import { authenticateToken, AuthRequest } from '../middleware/auth';
import { generateRoomCode } from '../utils/roomCode';
import { getLatestGameByRoomCode } from '../db/gameQueries';
import { rateLimit } from '../middleware/rateLimit';
import { parseRoomCode } from '../utils/validation';
import { getRoomJoinError } from '../games/kpsl/rooms';
import { allowRoomCreation, TOO_MANY_ROOMS_MESSAGE } from '../realtime/createGuard';

const router = Router();

// Against mass creation of rooms: per IP address here, and per user in realtime/createGuard.ts
const createLimit = rateLimit({ name: 'room-create', windowMs: 10 * 60 * 1000, max: 30, message: TOO_MANY_ROOMS_MESSAGE });
// Against guessing room codes (there are only about a million)
const joinLimit = rateLimit({ name: 'room-join', windowMs: 60 * 1000, max: 30, message: 'Too many attempts to join. Wait a moment.' });

// Create a room
router.post('/', createLimit, authenticateToken, async (req: AuthRequest, res: Response) => {
  const { mode, winsRequired } = req.body;

  if (!mode || !['classic', 'extended'].includes(mode)) {
    return res.status(400).json({ error: 'The mode is required (classic or extended)' });
  }
  if (!Number.isInteger(winsRequired) || winsRequired < 1 || winsRequired > 10) {
    return res.status(400).json({ error: 'The number of wins must be 1–10' });
  }
  if (!allowRoomCreation(req.userId!)) return res.status(429).json({ error: TOO_MANY_ROOMS_MESSAGE });

  try {
    let roomCode = generateRoomCode();
    // Makes sure the code is not in use already
    let exists = await pool.query('SELECT id FROM games WHERE room_code = $1 AND status != $2', [roomCode, 'finished']);
    while (exists.rows.length > 0) {
      roomCode = generateRoomCode();
      exists = await pool.query('SELECT id FROM games WHERE room_code = $1 AND status != $2', [roomCode, 'finished']);
    }

    const result = await pool.query(
      `INSERT INTO games (room_code, mode, wins_required, host_user_id, status)
       VALUES ($1, $2, $3, $4, 'lobby') RETURNING id, room_code, mode, wins_required, status`,
      [roomCode, mode, winsRequired, req.userId]
    );
    const game = result.rows[0];

    // The host joins as a player automatically
    await pool.query(
      'INSERT INTO game_players (game_id, user_id) VALUES ($1, $2)',
      [game.id, req.userId]
    );

    res.status(201).json({ game });
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

// Join a room
router.post('/:roomCode/join', joinLimit, authenticateToken, async (req: AuthRequest, res: Response) => {
  const roomCode = parseRoomCode(req.params.roomCode);
  if (!roomCode) return res.status(404).json({ error: 'Room not found' });

  try {
    const game = await getLatestGameByRoomCode(roomCode);
    if (!game) {
      return res.status(404).json({ error: 'Room not found' });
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

    await pool.query(
      'INSERT INTO game_players (game_id, user_id) VALUES ($1, $2) ON CONFLICT (game_id, user_id) DO NOTHING',
      [game.id, req.userId]
    );

    res.json({ gameId: game.id, roomCode });
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

export default router;