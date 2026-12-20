import { z } from 'zod';
import { ID_PATTERN, CODE_PATTERN, CATEGORY_IDS, MAX_AMOUNT, UPI_PATTERN } from '../../shared/index.js';

const id = z.string().regex(ID_PATTERN, 'Invalid id');
const timestamp = z.number().int().positive().max(9e15);
const amount = z.number().int().min(1).max(MAX_AMOUNT);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

export const code = z
  .string()
  .transform((s) => s.toUpperCase().replace(/[^A-Z0-9]/g, ''))
  .pipe(z.string().regex(CODE_PATTERN, 'Invalid group code'));

const member = z.object({
  id,
  name: z.string().trim().min(1).max(40),
  removed: z.boolean().default(false),
  // An invalid UPI ID is dropped rather than rejecting the whole group.
  upi: z.string().trim().toLowerCase().regex(UPI_PATTERN).optional().catch(undefined),
  updatedAt: timestamp,
});

export const groupSchema = z.object({
  id,
  name: z.string().trim().min(1).max(60),
  emoji: z.string().max(16).default('👥'),
  currency: z.string().regex(/^[A-Z]{3}$/).default('INR'),
  members: z
    .array(member)
    .min(1)
    .max(50)
    .refine((ms) => new Set(ms.map((m) => m.id)).size === ms.length, 'Duplicate member ids'),
  createdAt: timestamp,
  updatedAt: timestamp,
  deleted: z.boolean().default(false),
});

const split = z.object({
  memberId: id,
  amount: z.number().int().min(0).max(MAX_AMOUNT),
  value: z.number().optional(),
});

export const expenseSchema = z
  .object({
    id,
    groupId: id,
    description: z.string().trim().min(1).max(100),
    amount,
    paidBy: id,
    splitType: z.enum(['equal', 'exact', 'percent', 'shares']),
    splits: z.array(split).min(1).max(50),
    category: z.enum(CATEGORY_IDS).catch('other'),
    date: isoDate,
    note: z.string().max(500).default(''),
    createdAt: timestamp,
    updatedAt: timestamp,
    deleted: z.boolean().default(false),
  })
  .refine((e) => e.splits.reduce((a, s) => a + s.amount, 0) === e.amount, {
    message: 'Splits must add up to the total amount',
    path: ['splits'],
  });

export const settlementSchema = z
  .object({
    id,
    groupId: id,
    from: id,
    to: id,
    amount,
    date: isoDate,
    note: z.string().max(200).default(''),
    createdAt: timestamp,
    updatedAt: timestamp,
    deleted: z.boolean().default(false),
  })
  .refine((s) => s.from !== s.to, { message: 'Cannot pay yourself', path: ['to'] });

export const SCHEMAS = { groups: groupSchema, expenses: expenseSchema, settlements: settlementSchema };

/** Validate records one by one, so a single bad record never blocks the rest of a sync. */
export function validateEach(kind, records) {
  const valid = [];
  const rejected = [];
  for (const r of records ?? []) {
    const parsed = SCHEMAS[kind].safeParse(r);
    if (parsed.success) valid.push(parsed.data);
    else rejected.push({ kind, id: r?.id ?? null, error: parsed.error.issues[0]?.message ?? 'Invalid' });
  }
  return { valid, rejected };
}

const recordList = (max) => z.array(z.unknown()).max(max).default([]);

export const shareBody = z.object({
  group: z.unknown(),
  expenses: recordList(5000),
  settlements: recordList(5000),
});

export const joinBody = z.object({ code });

export const syncBody = z.object({
  groups: z
    .array(
      z.object({
        id,
        code,
        since: z.number().int().min(0).default(0),
      })
    )
    .max(100),
  changes: z
    .object({
      groups: recordList(100),
      expenses: recordList(5000),
      settlements: recordList(5000),
    })
    .default({}),
});
