import { Request, Response, NextFunction } from 'express';
import { verifyToken } from '../auth/tokens';

export interface AuthRequest extends Request {
  userId?: number;
  username?: string;
}

// REST-pyyntöjen tunnistus: "Authorization: Bearer <token>". Väärä, vanhentunut tai mitätöity
// tunniste → 401 (frontend kirjaa käyttäjän ulos). 403 tarkoittaa vain "ei oikeutta tähän".
export function authenticateToken(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers['authorization'];
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Kirjautuminen puuttuu' });

  verifyToken(token).then(claims => {
    if (!claims) return res.status(401).json({ error: 'Kirjautuminen on vanhentunut, kirjaudu uudelleen' });
    req.userId = claims.userId;
    req.username = claims.username;
    next();
  }).catch(err => {
    req.log.error({ err }, 'Palvelinvirhe');
    res.status(500).json({ error: 'Palvelinvirhe' });
  });
}
