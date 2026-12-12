import { z } from 'zod';

export const createServiceCategorySchema = z
  .object({
    parentCategoryId: z.union([z.string().trim().min(1), z.number().int().positive()]).optional().nullable(),
    categoryCode: z
      .string()
      .trim()
      .min(2)
      .max(50)
      .regex(/^[A-Z0-9_]+$/, 'categoryCode must be uppercase alphanumeric with underscores'),
    categoryName: z.string().trim().min(2).max(120),
    description: z.string().trim().max(500).optional().nullable(),
  })
  .strict();

export const createServiceSchema = z
  .object({
    serviceCategoryId: z.union([z.string().trim().min(1), z.number().int().positive()]),
    serviceCode: z
      .string()
      .trim()
      .min(2)
      .max(50)
      .regex(/^[A-Z0-9_]+$/, 'serviceCode must be uppercase alphanumeric with underscores'),
    serviceName: z.string().trim().min(2).max(150),
    description: z.string().trim().max(1000).optional().nullable(),
    durationMinutes: z.number().int().positive().max(1440).default(60),
    iconUrl: z.string().trim().max(500).optional().nullable(),
  })
  .strict();

export const upsertServiceRateCardSchema = z
  .object({
    cityId: z.union([z.string().trim().min(1), z.number().int().positive()]),
    visitingCharge: z.number().min(0).default(0),
    baseServiceCharge: z.number().min(0),
    hourlyCharge: z.number().min(0).optional().nullable(),
    minimumCharge: z.number().min(0).default(0),
    isActive: z.boolean().optional().default(true),
  })
  .strict();

export const createPricingRuleSchema = z
  .object({
    cityId: z.union([z.string().trim().min(1), z.number().int().positive()]),
    serviceCategoryId: z.union([z.string().trim().min(1), z.number().int().positive()]),
    vehicleTypeId: z.union([z.string().trim().min(1), z.number().int().positive()]).optional().nullable(),
    baseFare: z.number().min(0).default(0),
    baseDistanceKm: z.number().min(0).default(0),
    perKmRate: z.number().min(0).default(0),
    perMinuteWaitingRate: z.number().min(0).default(0),
    helperChargePerPerson: z.number().min(0).default(0),
    floorChargeWithoutElevator: z.number().min(0).default(0),
    volumeRatePerCuft: z.number().min(0).default(0),
    surgeMultiplier: z.number().min(1).max(10).default(1),
  })
  .strict();

export const createCouponSchema = z
  .object({
    couponCode: z
      .string()
      .trim()
      .min(3)
      .max(50)
      .regex(/^[A-Z0-9_-]+$/, 'couponCode must be uppercase alphanumeric'),
    description: z.string().trim().max(500).optional().nullable(),
    discountType: z.enum(['PERCENTAGE', 'FLAT']),
    discountValue: z.number().positive(),
    maxDiscountAmount: z.number().positive().optional().nullable(),
    minBookingAmount: z.number().min(0).default(0),
    usageLimitTotal: z.number().int().positive().optional().nullable(),
    usageLimitPerUser: z.number().int().positive().default(1),
    validFrom: z.string().datetime(),
    validUntil: z.string().datetime(),
  })
  .strict();

export const validateCouponSchema = z
  .object({
    couponCode: z.string().trim().min(1).max(50),
    bookingAmount: z.number().min(0),
  })
  .strict();

export const estimateFareSchema = z
  .object({
    bookingType: z.enum(['HOME_SERVICE', 'HOME_SHIFTING', 'OFFICE_SHIFTING', 'VEHICLE_RENTAL']),
    cityId: z.union([z.string().trim().min(1), z.number().int().positive()]),
    serviceCategoryId: z.union([z.string().trim().min(1), z.number().int().positive()]),
    vehicleTypeId: z.union([z.string().trim().min(1), z.number().int().positive()]).optional().nullable(),
    distanceKm: z.number().min(0).max(2000).optional().default(0),
    items: z
      .array(
        z.object({
          serviceId: z.union([z.string().trim().min(1), z.number().int().positive()]),
          quantity: z.number().int().positive().max(100).default(1),
        })
      )
      .optional(),
    inventoryItems: z
      .array(
        z.object({
          inventoryItemId: z.union([z.string().trim().min(1), z.number().int().positive()]),
          quantity: z.number().int().positive().max(500).default(1),
          needsPacking: z.boolean().optional().default(true),
        })
      )
      .optional(),
    helpersCount: z.number().int().min(0).max(20).optional().default(0),
    pickupFloor: z.number().int().min(0).max(100).optional().default(0),
    pickupHasElevator: z.boolean().optional().default(false),
    dropFloor: z.number().int().min(0).max(100).optional().default(0),
    dropHasElevator: z.boolean().optional().default(false),
    couponCode: z.string().trim().max(50).optional().nullable(),
  })
  .strict();
