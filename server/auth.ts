import crypto from 'crypto';

export interface OfficerCredentialRecord {
  email: string;
  password_hash: string;
  created_at: string;
}

interface SessionRecord {
  email: string;
  role: 'officer';
  expiresAtMs: number;
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const sessions = new Map<string, SessionRecord>();

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const stored = Buffer.from(keyHex, 'hex');
    if (derived.length !== stored.length) return false;
    return crypto.timingSafeEqual(derived, stored);
  } catch {
    return false;
  }
}

export function createOfficerSession(email: string): { token: string; expiresAt: string } {
  // Purge expired entries opportunistically
  const now = Date.now();
  for (const [key, sess] of sessions.entries()) {
    if (sess.expiresAtMs <= now) sessions.delete(key);
  }
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAtMs = now + SESSION_TTL_MS;
  sessions.set(sha256Hex(token), { email, role: 'officer', expiresAtMs });
  return { token, expiresAt: new Date(expiresAtMs).toISOString() };
}

export function verifyOfficerSession(authHeader?: string): { email: string; role: 'officer' } | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  const record = sessions.get(sha256Hex(token));
  if (!record) return null;
  if (record.expiresAtMs <= Date.now()) {
    sessions.delete(sha256Hex(token));
    return null;
  }
  return { email: record.email, role: record.role };
}

export function revokeOfficerSession(authHeader?: string): void {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return;
  const token = authHeader.slice(7).trim();
  if (!token) return;
  sessions.delete(sha256Hex(token));
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateTrackingCode(): string {
  const bytes = crypto.randomBytes(8);
  let chars = '';
  for (let i = 0; i < 8; i++) {
    chars += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `JS-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

export function normalizeTrackingCode(code: string): string {
  return code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function hashTrackingCode(code: string): string {
  return sha256Hex(normalizeTrackingCode(code));
}

export function verifyTrackingCode(providedCode: string, storedHash?: string): boolean {
  if (!providedCode || !storedHash) return false;
  const computed = hashTrackingCode(providedCode);
  return timingSafeEqualHex(computed, storedHash);
}

interface CitizenSessionRecord {
  citizenId: string;
  email: string;
  role: 'citizen';
  expiresAtMs: number;
}

const CITIZEN_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const citizenSessions = new Map<string, CitizenSessionRecord>();
export const CITIZEN_COOKIE_NAME = 'jansetu_citizen_session';

export function createCitizenSession(citizenId: string, email: string): {
  token: string;
  expiresAt: string;
  maxAgeSec: number;
} {
  const now = Date.now();
  for (const [key, sess] of citizenSessions.entries()) {
    if (sess.expiresAtMs <= now) citizenSessions.delete(key);
  }
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAtMs = now + CITIZEN_SESSION_TTL_MS;
  citizenSessions.set(sha256Hex(token), {
    citizenId,
    email,
    role: 'citizen',
    expiresAtMs,
  });
  return {
    token,
    expiresAt: new Date(expiresAtMs).toISOString(),
    maxAgeSec: Math.floor(CITIZEN_SESSION_TTL_MS / 1000),
  };
}

export function extractCitizenToken(cookieHeader?: string, authHeader?: string): string | null {
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const t = authHeader.slice(7).trim();
    if (t) return t;
  }
  if (cookieHeader) {
    const parts = cookieHeader.split(';');
    for (const part of parts) {
      const [k, ...rest] = part.trim().split('=');
      if (k === CITIZEN_COOKIE_NAME) {
        const val = decodeURIComponent(rest.join('=')).trim();
        if (val) return val;
      }
    }
  }
  return null;
}

export function verifyCitizenSession(
  cookieHeader?: string,
  authHeader?: string,
): { citizenId: string; email: string; role: 'citizen' } | null {
  const token = extractCitizenToken(cookieHeader, authHeader);
  if (!token) return null;
  const key = sha256Hex(token);
  const record = citizenSessions.get(key);
  if (!record) return null;
  if (record.expiresAtMs <= Date.now()) {
    citizenSessions.delete(key);
    return null;
  }
  return { citizenId: record.citizenId, email: record.email, role: record.role };
}

export function revokeCitizenSession(cookieHeader?: string, authHeader?: string): void {
  const token = extractCitizenToken(cookieHeader, authHeader);
  if (!token) return;
  citizenSessions.delete(sha256Hex(token));
}
