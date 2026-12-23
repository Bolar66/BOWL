import { Router } from 'express';
import { getPicture } from '../db/avatars';

const router = Router();

// The own profile picture of a player in a game room. An <img> cannot send the login token, so the address itself is the
// key: only those who have been sent it (the players of the same room) know it.
router.get('/:userId/:fingerprint', async (req, res) => {
  const { userId, fingerprint } = req.params;
  if (!/^\d{1,9}$/.test(userId) || !/^[a-f0-9]{32}$/.test(fingerprint)) return res.status(404).end();
  try {
    const picture = await getPicture(Number(userId), fingerprint);
    if (!picture) return res.status(404).end();
    // Only the browser of the player keeps it, and for a day: a deleted picture must not live on elsewhere
    res.setHeader('Cache-Control', 'private, max-age=86400, immutable');
    // The big screen of the studio draws the picture on a canvas, which the browser allows only with this header. No login
    // is involved, so it does not open anything else.
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.type(picture.type).send(picture.data);
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).end();
  }
});

export default router;
