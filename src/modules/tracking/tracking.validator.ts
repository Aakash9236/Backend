import { z } from 'zod';

export const toggleAvailabilitySchema = z
  .object({
    isOnline: z.boolean(),
  })
  .strict();

export const updateLocationSchema = z
  .object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    heading: z.number().min(0).max(360).optional().nullable(),
    speedKph: z.number().min(0).max(300).optional().nullable(),
    accuracyMeters: z.number().min(0).max(10000).optional().nullable(),
    batteryPercentage: z.number().int().min(0).max(100).optional().nullable(),
    bookingId: z.union([z.string().trim().min(1), z.number().int().positive()]).optional().nullable(),
  })
  .strict();

export const nearbyQuerySchema = z.object({
  latitude: z.preprocess((v) => Number(v), z.number().min(-90).max(90)),
  longitude: z.preprocess((v) => Number(v), z.number().min(-180).max(180)),
  radiusKm: z.preprocess((v) => (v !== undefined ? Number(v) : 10), z.number().positive().max(100).default(10)),
  limit: z.preprocess((v) => (v !== undefined ? parseInt(String(v), 10) : 20), z.number().int().positive().max(50).default(20)),
});
