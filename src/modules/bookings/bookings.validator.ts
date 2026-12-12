import { z } from 'zod';

export const createHomeServiceBookingSchema = z
  .object({
    serviceCategoryId: z.union([z.string().trim().min(1), z.number().int().positive()]),
    cityId: z.union([z.string().trim().min(1), z.number().int().positive()]),
    scheduledAt: z.string().datetime(),
    pickupAddressId: z.union([z.string().trim().min(1), z.number().int().positive()]),
    specialInstructions: z.string().trim().max(1000).optional().nullable(),
    couponCode: z.string().trim().max(50).optional().nullable(),
    items: z
      .array(
        z.object({
          serviceId: z.union([z.string().trim().min(1), z.number().int().positive()]),
          quantity: z.number().int().positive().max(100).default(1),
        })
      )
      .min(1, 'At least one service item is required'),
  })
  .strict();

export const createShiftingBookingSchema = z
  .object({
    bookingType: z.enum(['HOME_SHIFTING', 'OFFICE_SHIFTING']).default('HOME_SHIFTING'),
    serviceCategoryId: z.union([z.string().trim().min(1), z.number().int().positive()]),
    cityId: z.union([z.string().trim().min(1), z.number().int().positive()]),
    scheduledAt: z.string().datetime(),
    pickupAddressId: z.union([z.string().trim().min(1), z.number().int().positive()]),
    dropAddressId: z.union([z.string().trim().min(1), z.number().int().positive()]),
    vehicleTypeId: z.union([z.string().trim().min(1), z.number().int().positive()]),
    distanceKm: z.number().min(0).max(2000).default(5),
    specialInstructions: z.string().trim().max(1000).optional().nullable(),
    couponCode: z.string().trim().max(50).optional().nullable(),
    inventoryItems: z
      .array(
        z.object({
          inventoryItemId: z.union([z.string().trim().min(1), z.number().int().positive()]),
          quantity: z.number().int().positive().max(500).default(1),
          needsPacking: z.boolean().optional().default(true),
          needsDismantling: z.boolean().optional().default(false),
        })
      )
      .optional()
      .default([]),
    laborDetails: z
      .object({
        pickupFloor: z.number().int().min(0).max(100).default(0),
        pickupHasElevator: z.boolean().default(false),
        dropFloor: z.number().int().min(0).max(100).default(0),
        dropHasElevator: z.boolean().default(false),
        helpersCountRequested: z.number().int().min(0).max(20).default(0),
      })
      .optional(),
  })
  .strict();

export const createVehicleRentalBookingSchema = z
  .object({
    serviceCategoryId: z.union([z.string().trim().min(1), z.number().int().positive()]),
    cityId: z.union([z.string().trim().min(1), z.number().int().positive()]),
    scheduledAt: z.string().datetime(),
    pickupAddressId: z.union([z.string().trim().min(1), z.number().int().positive()]),
    dropAddressId: z.union([z.string().trim().min(1), z.number().int().positive()]).optional().nullable(),
    vehicleTypeId: z.union([z.string().trim().min(1), z.number().int().positive()]),
    distanceKm: z.number().min(0).max(2000).default(10),
    estimatedDurationMinutes: z.number().int().positive().max(10080).optional().default(120),
    specialInstructions: z.string().trim().max(1000).optional().nullable(),
    couponCode: z.string().trim().max(50).optional().nullable(),
  })
  .strict();

export const cancelBookingSchema = z
  .object({
    reason: z.string().trim().min(3, 'Cancellation reason is required').max(500),
  })
  .strict();

export const transitionBookingStatusSchema = z
  .object({
    status: z.enum([
      'ASSIGNED',
      'ACCEPTED',
      'PARTNER_ON_THE_WAY',
      'ARRIVED',
      'IN_PROGRESS',
      'COMPLETED',
    ]),
    comment: z.string().trim().max(500).optional(),
  })
  .strict();

export const dispatchBookingSchema = z
  .object({
    radiusKm: z.number().positive().max(100).optional().default(15),
    maxOffers: z.number().int().positive().max(20).optional().default(5),
    includeWorkers: z.boolean().optional().default(true),
    targetPartnerIds: z
      .array(z.union([z.string().trim().min(1), z.number().int().positive()]))
      .optional(),
    targetWorkerIds: z
      .array(z.union([z.string().trim().min(1), z.number().int().positive()]))
      .optional(),
  })
  .strict();

export const rejectOfferSchema = z
  .object({
    reason: z.string().trim().max(500).optional(),
  })
  .strict();
