import { createHash, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { UserModel, type Role, type UserDocument } from '../../models/User';
import { ApiError } from '../../middleware/error';
import { permissionsFor } from '../../config/permissions';
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../../utils/jwt';

const SALT_ROUNDS = 10;

/**
 * Refresh tokens are long random strings, so they are stored as a SHA-256
 * digest and compared in constant time. bcrypt is the wrong tool here: it
 * truncates its input at 72 bytes, which is shorter than a JWT, and two tokens
 * that share their first 72 bytes would look identical.
 */
function digest(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function digestsMatch(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  return left.length === right.length && timingSafeEqual(left, right);
}

export interface AuthResult {
  user: { id: string; name: string; email: string; role: Role; permissions: string[] };
  accessToken: string;
  refreshToken: string;
}

function toPublicUser(user: UserDocument) {
  return {
    id: user.id as string,
    name: user.name,
    email: user.email,
    role: user.role,
    permissions: permissionsFor(user.role, user.permissions ?? []),
  };
}

async function issueTokens(user: UserDocument): Promise<AuthResult> {
  const payload = {
    sub: user.id as string,
    role: user.role,
    permissions: permissionsFor(user.role, user.permissions ?? []),
  };
  const accessToken = signAccessToken(payload);
  const refreshToken = signRefreshToken(payload);
  user.refreshTokenHash = digest(refreshToken);
  await user.save();
  return { user: toPublicUser(user), accessToken, refreshToken };
}

/**
 * Creates the very first admin of a fresh database. Everything else is created
 * by an admin through /api/users, so there is exactly one way in and it closes
 * itself the moment an admin exists.
 */
export async function bootstrapAdmin(input: {
  name: string;
  email: string;
  password: string;
}): Promise<AuthResult> {
  const admins = await UserModel.countDocuments({ role: 'admin' });
  if (admins > 0) {
    throw new ApiError(409, 'An admin already exists');
  }

  const existing = await UserModel.findOne({ email: input.email.toLowerCase() });
  if (existing) {
    throw new ApiError(409, 'An account with that email already exists');
  }

  const passwordHash = await bcrypt.hash(input.password, SALT_ROUNDS);
  const user = await UserModel.create({
    name: input.name,
    email: input.email.toLowerCase(),
    passwordHash,
    role: 'admin',
  });

  return issueTokens(user);
}

export async function login(email: string, password: string): Promise<AuthResult> {
  const user = await UserModel.findOne({ email: email.toLowerCase() }).select(
    '+passwordHash +refreshTokenHash',
  );
  if (!user) {
    throw new ApiError(401, 'Invalid email or password');
  }

  const valid = await user.comparePassword(password);
  if (!valid) {
    throw new ApiError(401, 'Invalid email or password');
  }

  if (!user.active) {
    throw new ApiError(403, 'This account is deactivated. Ask an admin to restore it.');
  }

  return issueTokens(user);
}

export async function refresh(token: string): Promise<AuthResult> {
  let payload;
  try {
    payload = verifyRefreshToken(token);
  } catch {
    throw new ApiError(401, 'Invalid or expired refresh token');
  }

  const user = await UserModel.findById(payload.sub).select('+refreshTokenHash');
  if (!user || !user.refreshTokenHash) {
    throw new ApiError(401, 'Session is no longer valid');
  }

  if (!user.active) {
    throw new ApiError(403, 'This account is deactivated');
  }

  const matches = digestsMatch(digest(token), user.refreshTokenHash);
  if (!matches) {
    throw new ApiError(401, 'Session is no longer valid');
  }

  return issueTokens(user);
}

export async function logout(userId: string): Promise<void> {
  await UserModel.findByIdAndUpdate(userId, { refreshTokenHash: null });
}

export async function getProfile(userId: string) {
  const user = await UserModel.findById(userId);
  if (!user) {
    throw new ApiError(404, 'User not found');
  }
  return toPublicUser(user);
}

/**
 * Changing your own password needs the current one, so a stolen access token
 * alone cannot lock the owner out. Every other session is dropped afterwards.
 */
export async function changePassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const user = await UserModel.findById(userId).select('+passwordHash');
  if (!user) {
    throw new ApiError(404, 'User not found');
  }

  const valid = await user.comparePassword(currentPassword);
  if (!valid) {
    throw new ApiError(400, 'The current password is not correct');
  }

  user.passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
  user.refreshTokenHash = null;
  await user.save();
}
