import bcrypt from 'bcryptjs';
import mongoose, { Schema, type HydratedDocument, type Model } from 'mongoose';

export const ROLES = ['admin', 'manager', 'hr', 'accountant', 'warehouse', 'cashier'] as const;
export type Role = (typeof ROLES)[number];

export interface User {
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
  /** Extra abilities given to this one person on top of what the role allows. */
  permissions: string[];
  active: boolean;
  refreshTokenHash?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserMethods {
  comparePassword(candidate: string): Promise<boolean>;
}

type UserModel = Model<User, Record<string, never>, UserMethods>;

const userSchema = new Schema<User, UserModel, UserMethods>(
  {
    name: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, default: 'cashier', required: true },
    permissions: { type: [String], default: [] },
    active: { type: Boolean, default: true, required: true },
    refreshTokenHash: { type: String, default: null, select: false },
  },
  { timestamps: true },
);

userSchema.methods.comparePassword = function comparePassword(
  candidate: string,
): Promise<boolean> {
  return bcrypt.compare(candidate, this.passwordHash);
};

export type UserDocument = HydratedDocument<User, UserMethods>;

export const UserModel = mongoose.model<User, UserModel>('User', userSchema);
