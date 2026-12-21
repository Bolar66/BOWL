import { Router, Response } from 'express';
import { pool } from '../db/pool';
import { authenticateToken, AuthRequest } from '../middleware/auth';
import { generateRoomCode } from '../utils/roomCode';
import { getLatestGameByRoomCode } from '../db/gameQueries';
import { rateLimit } from '../middleware/rateLimit';
import { parseRoomCode } from '../utils/validation';
import { getRoomJoinError } from '../games/kpsl/rooms';

const router = Router();

// Against mass creation of rooms
const createLimit = rateLimit({ name: 'room-create', windowMs: 10 * 60 * 1000, max: 30, message: 'Liikaa huoneita lyhyessä ajassa — odota hetki' });
// Against guessing room codes (there are only about a million)
const joinLimit = rateLimit({ name: 'room-join', windowMs: 60 * 1000, max: 30, message: 'Liikaa liittymisyrityksiä — odota hetki' });

// Create a room
router.post('/', createLimit, authenticateToken, async (req: AuthRequest, res: Response) => {
  const { mode, winsRequired } = req.body;

  if (!mode || !['classic', 'extended'].includes(mode)) {
    return res.status(400).json({ error: 'Moodi vaaditaan (classic tai extended)' });
  }
  if (!Number.isInteger(winsRequired) || winsRequired < 1 || winsRequired > 10) {
    return res.status(400).json({ error: 'Voittorajan pitää olla 1–10' });
  }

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
    res.status(500).json({ error: 'Palvelinvirhe' });
  }
});

// Join a room
router.post('/:roomCode/join', joinLimit, authenticateToken, async (req: AuthRequest, res: Response) => {
  const roomCode = parseRoomCode(req.params.roomCode);
  if (!roomCode) return res.status(404).json({ error: 'Huonetta ei löytynyt' });

  try {
    const game = await getLatestGameByRoomCode(roomCode);
    if (!game) {
      return res.status(404).json({ error: 'Huonetta ei löytynyt' });
    }

    // The state of a running room is in the server's memory (games/kpsl), and it decides whether joining is
    // possible. If the room is not in memory, the state in the database decides.
    const joinError = getRoomJoinError(roomCode, req.userId!);
    if (joinError) {
      return res.status(400).json({ error: joinError });
    }
    if (joinError === undefined && game.status !== 'lobby') {
      return res.status(400).json({ error: 'Tämä peli on jo päättynyt' });
    }

    await pool.query(
      'INSERT INTO game_players (game_id, user_id) VALUES ($1, $2) ON CONFLICT (game_id, user_id) DO NOTHING',
      [game.id, req.userId]
    );

    res.json({ gameId: game.id, roomCode });
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Palvelinvirhe' });
  }
});

export default router;