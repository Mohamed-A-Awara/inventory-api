import type { Role } from '../models/User';

/**
 * A permission is one named ability. Roles are the everyday shortcut; a person
 * can also be given one extra ability without changing their whole role, which
 * is how "let Sara adjust stock too" stays a small decision.
 */
export const PERMISSIONS = [
  'stock.adjust',
  'stock.transfer',
  'stock.count',
  'stock.writeoff',
  'purchase.manage',
  'custody.manage',
  'finance.expenses',
  'finance.reports',
  'people.manage',
  'user.manage',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  admin: [...PERMISSIONS],
  manager: [
    'stock.adjust',
    'stock.transfer',
    'stock.count',
    'stock.writeoff',
    'purchase.manage',
    'custody.manage',
    'finance.expenses',
    'finance.reports',
    'people.manage',
  ],
  hr: ['people.manage'],
  accountant: ['finance.expenses', 'finance.reports'],
  warehouse: ['stock.adjust', 'stock.transfer', 'stock.count', 'stock.writeoff', 'custody.manage'],
  cashier: [],
};

export function permissionsFor(role: Role, extras: string[] = []): Permission[] {
  const base = ROLE_PERMISSIONS[role] ?? [];
  const extra = extras.filter((value): value is Permission =>
    (PERMISSIONS as readonly string[]).includes(value),
  );
  return [...new Set([...base, ...extra])];
}

export function roleHas(role: Role, permission: Permission): boolean {
  return (ROLE_PERMISSIONS[role] ?? []).includes(permission);
}
