import bcrypt from 'bcryptjs';
import { UserModel, type Role, type UserDocument } from '../../models/User';
import { ApiError } from '../../middleware/error';
import { escapeRegex, type Page } from '../../utils/validate';

const SALT_ROUNDS = 10;

export interface ListUsersQuery extends Page {
  search: string | null;
  role: Role | null;
  active: boolean | null;
}

function toPublicUser(user: UserDocument) {
  return {
    id: user.id as string,
    name: user.name,
    email: user.email,
    role: user.role,
    permissions: user.permissions ?? [],
    active: user.active,
    createdAt: user.createdAt,
  };
}

export async function listUsers(query: ListUsersQuery) {
  const filter: Record<string, unknown> = {};
  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ name: pattern }, { email: pattern }];
  }
  if (query.role) filter.role = query.role;
  if (query.active !== null) filter.active = query.active;

  const [items, total] = await Promise.all([
    UserModel.find(filter).sort({ createdAt: -1 }).skip(query.skip).limit(query.limit),
    UserModel.countDocuments(filter),
  ]);

  return {
    items: items.map(toPublicUser),
    total,
    page: query.page,
    limit: query.limit,
  };
}

export async function createUser(input: {
  name: string;
  email: string;
  password: string;
  role: Role;
  permissions?: string[];
}) {
  const existing = await UserModel.findOne({ email: input.email.toLowerCase() });
  if (existing) {
    throw new ApiError(409, 'An account with that email already exists');
  }

  const passwordHash = await bcrypt.hash(input.password, SALT_ROUNDS);
  const user = await UserModel.create({
    name: input.name,
    email: input.email.toLowerCase(),
    passwordHash,
    role: input.role,
    permissions: input.permissions ?? [],
  });

  return toPublicUser(user);
}

/** Refuse any change that would leave the system without a single admin. */
async function assertNotLastAdmin(user: UserDocument, nextRole: Role, nextActive: boolean) {
  const losingAdmin = user.role === 'admin' && (nextRole !== 'admin' || !nextActive);
  if (!losingAdmin) return;

  const admins = await UserModel.countDocuments({ role: 'admin', active: true });
  if (admins <= 1) {
    throw new ApiError(409, 'The last active admin cannot be demoted or deactivated');
  }
}

export async function updateUser(
  id: string,
  input: { name?: string; role?: Role; active?: boolean; permissions?: string[] },
) {
  const user = await UserModel.findById(id);
  if (!user) {
    throw new ApiError(404, 'User not found');
  }

  const nextRole = input.role ?? user.role;
  const nextActive = input.active ?? user.active;
  await assertNotLastAdmin(user, nextRole, nextActive);

  if (input.name !== undefined) user.name = input.name;
  user.role = nextRole;
  if (input.permissions !== undefined) user.permissions = input.permissions;
  user.active = nextActive;
  await user.save();

  return toPublicUser(user);
}

export async function resetPassword(id: string, newPassword: string) {
  const user = await UserModel.findById(id);
  if (!user) {
    throw new ApiError(404, 'User not found');
  }
  user.passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
  user.refreshTokenHash = null;
  await user.save();
}
