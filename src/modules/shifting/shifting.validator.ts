import { z } from 'zod';

export const createInventoryCategorySchema = z
  .object({
    categoryName: z.string().trim().min(2).max(100),
    displayOrder: z.number().int().min(0).default(0),
  })
  .strict();

export const createInventoryItemSchema = z
  .object({
    inventoryCategoryId: z.union([z.string().trim().min(1), z.number().int().positive()]),
    itemName: z.string().trim().min(2).max(150),
    estimatedVolumeCuft: z.number().min(0).default(10),
    estimatedWeightKg: z.number().min(0).optional().nullable(),
    requiresDismantling: z.boolean().default(false),
    fragile: z.boolean().default(false),
    basePackingCharge: z.number().min(0).default(0),
  })
  .strict();

export const createVehicleTypeSchema = z
  .object({
    serviceCategoryId: z.union([z.string().trim().min(1), z.number().int().positive()]),
    typeCode: z
      .string()
      .trim()
      .min(2)
      .max(50)
      .regex(/^[A-Z0-9_]+$/),
    typeName: z.string().trim().min(2).max(100),
    capacityKg: z.number().positive(),
    volumeCuft: z.number().positive().optional().nullable(),
    baseFare: z.number().min(0).default(0),
    perKmRate: z.number().min(0).default(0),
    perMinuteRate: z.number().min(0).default(0),
    iconUrl: z.string().trim().max(500).optional().nullable(),
  })
  .strict();
