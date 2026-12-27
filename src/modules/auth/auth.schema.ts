import { t } from 'elysia';

export const registerBodySchema = t.Object({
  name: t.String({
    minLength: 1,
    maxLength: 150,
    description: 'Full display name (supports Khmer & English UTF-8)',
    examples: ['សុខ ដារ៉ា (Sok Dara)'],
  }),
  email: t.String({
    format: 'email',
    maxLength: 255,
    description: 'Unique email address',
    examples: ['staff@pos.local'],
  }),
  password: t.String({
    minLength: 6,
    maxLength: 128,
    description: 'Account password (min 6 characters)',
    examples: ['Staff123!'],
  }),
  username: t.Optional(
    t.String({
      minLength: 2,
      maxLength: 80,
      description: 'Optional lowercase login username (auto-generated from email if omitted)',
      examples: ['sokdara'],
    }),
  ),
  role: t.Optional(
    t.Union(
      [
        t.Literal('admin'),
        t.Literal('cashier'),
      ],
      {
        description: 'Staff role (defaults to cashier/Seller; Developer/admin requires admin)',
        examples: ['cashier'],
      },
    ),
  ),
  location: t.Optional(
    t.String({
      maxLength: 120,
      description: 'Assigned branch location',
      examples: ['Phnom Penh'],
    }),
  ),
});

export const loginBodySchema = t.Object({
  email: t.String({
    format: 'email',
    maxLength: 255,
    description: 'Employee email address',
    examples: ['admin@pos.local'],
  }),
  password: t.String({
    minLength: 1,
    maxLength: 128,
    description: 'Account password',
    examples: ['Admin123!'],
  }),
});

export const refreshBodySchema = t.Object({
  refreshToken: t.String({
    minLength: 1,
    description: 'Valid refresh token previously returned by /auth/login or /auth/refresh',
  }),
});

export const logoutBodySchema = t.Optional(
  t.Object({
    refreshToken: t.Optional(
      t.String({
        minLength: 1,
        description: 'Optional specific refresh token to revoke (revokes all active tokens if omitted)',
      }),
    ),
  }),
);

export const updateMeBodySchema = t.Object({
  name: t.Optional(t.String({ minLength: 1, maxLength: 150 })),
  username: t.Optional(t.String({ minLength: 2, maxLength: 80 })),
  email: t.Optional(t.Nullable(t.String({ format: 'email', maxLength: 255 }))),
  phoneNumber: t.Optional(t.Nullable(t.String({ maxLength: 32 }))),
  location: t.Optional(t.String({ minLength: 1, maxLength: 120 })),
  avatarUrl: t.Optional(t.Nullable(t.String({ maxLength: 1000 }))),
  brandName: t.Optional(t.Nullable(t.String({ maxLength: 150 }))),
  brandSubtitle: t.Optional(t.Nullable(t.String({ maxLength: 150 }))),
  brandLogoUrl: t.Optional(t.Nullable(t.String({ maxLength: 1000 }))),
});
