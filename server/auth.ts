import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Request, Response, NextFunction } from 'express';
import { config } from './config.ts';
import type { SafeUser, UserRecord, UserRole } from './types.ts';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function signToken(payload: { sub: string; role: UserRole; jti: string; exp: number }): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', config.sessionSecret)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyToken(token: string): { sub: string; role: UserRole; jti: string; exp: number } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', config.sessionSecret)
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!decoded.sub || !decoded.role || !decoded.jti || !decoded.exp) return null;
    if (Date.now() > decoded.exp * 1000) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function toSafeUser(user: UserRecord): SafeUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    avatarInitials: user.avatar_initials,
    createdAt: user.created_at,
  };
}

export function createSession(db: DatabaseSync, user: UserRecord): { token: string; expiresAt: string } {
  const jti = crypto.randomUUID();
  const exp = Math.floor(Date.now() / 1000) + config.sessionTtlSeconds;
  const expiresAt = new Date(exp * 1000).toISOString();
  const token = signToken({ sub: user.id, role: user.role, jti, exp });
  const tokenHash = hashToken(token);

  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, expires_at, revoked_at, created_at)
     VALUES (?, ?, ?, NULL, ?)`
  ).run(tokenHash, user.id, expiresAt, new Date().toISOString());

  return { token, expiresAt };
}

export function revokeSession(db: DatabaseSync, token: string): void {
  const tokenHash = hashToken(token);
  db.prepare(`UPDATE sessions SET revoked_at = ? WHERE token_hash = ?`).run(
    new Date().toISOString(),
    tokenHash
  );
}

export interface AuthenticatedRequest extends Request {
  user?: SafeUser;
  authToken?: string;
  requestId: string;
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  const queryToken = typeof req.query.token === 'string' ? req.query.token : null;
  return queryToken;
}

export function authenticateOptional(db: DatabaseSync) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const authReq = req as AuthenticatedRequest;
    const token = extractBearerToken(req);
    if (!token) return next();

    const parsed = verifyToken(token);
    if (!parsed) return next();

    const tokenHash = hashToken(token);
    const sessionRow = db
      .prepare(`SELECT user_id, expires_at, revoked_at FROM sessions WHERE token_hash = ?`)
      .get(tokenHash) as { user_id: string; expires_at: string; revoked_at: string | null } | undefined;

    if (!sessionRow || sessionRow.revoked_at || new Date(sessionRow.expires_at).getTime() <= Date.now()) {
      return next();
    }

    const userRow = db
      .prepare(`SELECT * FROM users WHERE id = ?`)
      .get(sessionRow.user_id) as UserRecord | undefined;
    if (userRow) {
      authReq.user = toSafeUser(userRow);
      authReq.authToken = token;
    }
    next();
  };
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const authReq = req as AuthenticatedRequest;
  if (!authReq.user) {
    res.status(401).json({
      ok: false,
      data: null,
      error: {
        code: 'UNAUTHORIZED',
        message: 'Authentication required. Provide a valid Bearer session token.',
      },
      requestId: authReq.requestId,
    });
    return;
  }
  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const authReq = req as AuthenticatedRequest;
    if (!authReq.user) {
      res.status(401).json({
        ok: false,
        data: null,
        error: { code: 'UNAUTHORIZED', message: 'Authentication required.' },
        requestId: authReq.requestId,
      });
      return;
    }
    if (!allowedRoles.includes(authReq.user.role)) {
      res.status(403).json({
        ok: false,
        data: null,
        error: {
          code: 'FORBIDDEN',
          message: `Role '${authReq.user.role}' is not authorized for this action.`,
        },
        requestId: authReq.requestId,
      });
      return;
    }
    next();
  };
}
