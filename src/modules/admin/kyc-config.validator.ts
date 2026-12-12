import { z } from 'zod';

export const createKycDocumentTypeSchema = z
  .object({
    typeCode: z
      .string()
      .trim()
      .min(2)
      .max(60)
      .regex(/^[A-Z0-9_]+$/, 'typeCode must be uppercase alphanumeric with underscores'),
    typeName: z.string().trim().min(2).max(120),
    description: z.string().trim().max(500).optional().nullable(),
    requiresExpiryDate: z.boolean().optional().default(false),
  })
  .strict();

export const upsertKycRuleSchema = z
  .object({
    roleName: z.enum(['PARTNER', 'DRIVER', 'WORKER', 'VEHICLE']),
    profileType: z.string().trim().min(1).max(60).default('DEFAULT'),
    documentTypeId: z.union([z.string().trim().min(1), z.number().int().positive()]),
    isMandatory: z.boolean().default(true),
    validityDays: z.number().int().positive().max(3650).optional().nullable(),
    isActive: z.boolean().optional().default(true),
  })
  .strict();

export const updateKycRuleSchema = z
  .object({
    isMandatory: z.boolean().optional(),
    validityDays: z.number().int().positive().max(3650).optional().nullable(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const kycRuleFilterQuerySchema = z.object({
  roleName: z.enum(['PARTNER', 'DRIVER', 'WORKER', 'VEHICLE']).optional(),
  profileType: z.string().trim().max(60).optional(),
  isActive: z.preprocess((val) => {
    if (val === 'true' || val === true) return true;
    if (val === 'false' || val === false) return false;
    return undefined;
  }, z.boolean().optional()),
});

export const assignPermissionSchema = z
  .object({
    permissionCode: z.string().trim().min(2).max(100),
  })
  .strict();
