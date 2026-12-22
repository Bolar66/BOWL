import { Request, Response, NextFunction } from 'express';
import { verifyToken } from '../auth/tokens';

export interface AuthRequest extends Request {
  userId?: number;
  username?: string;
  // The login that the token belongs to (auth/tokens.ts)
  sessionId?: number | null;
}

// Authentication of REST requests: "Authorization: Bearer <token>". A wrong, expired or revoked token → 401
// (the frontend logs the user out). 403 only means "not allowed to do this".
export function authenticateToken(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers['authorization'];
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'You are not logged in' });

  verifyToken(token).then(claims => {
    if (!claims) return res.status(401).json({ error: 'Your login has expired. Please log in again.' });
    req.userId = claims.userId;
    req.username = claims.username;
    req.sessionId = claims.sessionId;
    next();
  }).catch(err => {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  });
}
