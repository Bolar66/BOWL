import { Request, Response, NextFunction } from 'express';
import { verifyToken } from '../auth/tokens';

export interface AuthRequest extends Request {
  userId?: number;
  username?: string;
}

// Authentication of REST requests: "Authorization: Bearer <token>". A wrong, expired or revoked token → 401
// (the frontend logs the user out). 403 only means "not allowed to do this".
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
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Palvelinvirhe' });
  });
}
