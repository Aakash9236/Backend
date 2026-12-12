import { z } from 'zod';

export const paginationQuerySchema = z.object({
  page: z.preprocess(
    (val) => (val !== undefined && val !== null && val !== '' ? parseInt(String(val), 10) : 1),
    z.number().int().positive().default(1)
  ),
  limit: z.preprocess(
    (val) => (val !== undefined && val !== null && val !== '' ? parseInt(String(val), 10) : 20),
    z.number().int().positive().max(100).default(20)
  ),
});

export const createReviewSchema = z
  .object({
    bookingId: z.union([z.string().trim().min(1), z.number().int().positive()]),
    revieweeUserId: z.union([z.string().trim().min(1), z.number().int().positive()]).optional(),
    rating: z.number().int().min(1).max(5),
    reviewTitle: z.string().trim().max(150).optional().nullable(),
    comment: z.string().trim().max(2000).optional().nullable(),
    tags: z.array(z.string().trim().max(50)).max(10).optional().default([]),
    isPublic: z.boolean().optional().default(true),
  })
  .strict();
