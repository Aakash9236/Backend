import { prisma } from '../../../config/db.config';
import { DateUtil } from '../../../common/utils/date.util';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from '../../../common/errors';
import { IKycPolicyProvider, KycRule } from './kyc-validation.service';
import {
  IWorkerKycPolicyProvider,
  WorkerKycPolicyParams,
  WorkerKycRule,
} from '../../workers/services/worker-kyc.service';

export interface AdminContextInfo {
  ipAddress?: string;
  userAgent?: string;
}

/**
 * Database-backed Dynamic KYC Policy Provider for Partners (Phase 6F).
 * Reads live active `kyc_requirement_rules` joined with `kyc_document_types`.
 */
export class DatabasePartnerKycPolicyProvider implements IKycPolicyProvider {
  public async getRulesForPartner(partner: {
    id: bigint;
    profileType: string;
  }): Promise<KycRule | null> {
    const profileType = (partner.profileType || 'DEFAULT').toUpperCase();
    const rules = await prisma.kycRequirementRule.findMany({
      where: {
        roleName: 'PARTNER',
        isActive: true,
        profileType: { in: [profileType, 'DEFAULT'] },
        documentType: { isActive: true },
      },
      include: { documentType: true },
    });

    const requiredTypes = new Set<string>();
    const optionalTypes = new Set<string>();
    let minValidityDays: number | undefined = undefined;

    for (const r of rules) {
      if (r.isMandatory) {
        requiredTypes.add(r.documentType.typeCode);
      } else {
        optionalTypes.add(r.documentType.typeCode);
      }
      if (r.validityDays && (minValidityDays === undefined || r.validityDays < minValidityDays)) {
        minValidityDays = r.validityDays;
      }
    }

    return {
      requiredTypes: Array.from(requiredTypes),
      optionalTypes: Array.from(optionalTypes),
      validityDays: minValidityDays,
    };
  }
}

/**
 * Database-backed Dynamic KYC Policy Provider for Workers (Phase 6F).
 */
export class DatabaseWorkerKycPolicyProvider implements IWorkerKycPolicyProvider {
  public async getRulesForWorker(params: WorkerKycPolicyParams): Promise<WorkerKycRule | null> {
    const workerType = (params.workerType || 'DEFAULT').toUpperCase();
    const rules = await prisma.kycRequirementRule.findMany({
      where: {
        roleName: 'WORKER',
        isActive: true,
        profileType: { in: [workerType, 'DEFAULT'] },
        documentType: { isActive: true },
      },
      include: { documentType: true },
    });

    if (rules.length === 0) {
      return {
        requiredDocumentTypes: ['IDENTITY_PROOF', 'PROFILE_PHOTO'],
        optionalDocumentTypes: [],
      };
    }

    const requiredSet = new Set<string>();
    const optionalSet = new Set<string>();
    for (const r of rules) {
      if (r.isMandatory) requiredSet.add(r.documentType.typeCode);
      else optionalSet.add(r.documentType.typeCode);
    }

    return {
      requiredDocumentTypes: Array.from(requiredSet),
      optionalDocumentTypes: Array.from(optionalSet),
    };
  }
}

export class KycConfigService {
  public async listDocumentTypes(includeInactive = false) {
    const types = await prisma.kycDocumentType.findMany({
      where: includeInactive ? undefined : { isActive: true },
      orderBy: { typeCode: 'asc' },
    });
    return types.map((t) => ({
      id: t.id.toString(),
      typeCode: t.typeCode,
      typeName: t.typeName,
      description: t.description,
      requiresExpiryDate: t.requiresExpiryDate,
      isActive: t.isActive,
      createdAt: t.createdAt.toISOString(),
    }));
  }

  public async createDocumentType(
    adminUserIdStr: string,
    input: {
      typeCode: string;
      typeName: string;
      description?: string | null;
      requiresExpiryDate?: boolean;
    },
    ctx: AdminContextInfo = {}
  ) {
    const adminUserId = BigInt(adminUserIdStr);
    const typeCode = input.typeCode.trim().toUpperCase();

    const existing = await prisma.kycDocumentType.findUnique({
      where: { typeCode },
    });
    if (existing) {
      throw new ConflictError(`KYC document type '${typeCode}' already exists.`);
    }

    const created = await prisma.$transaction(async (tx) => {
      const docType = await tx.kycDocumentType.create({
        data: {
          typeCode,
          typeName: input.typeName.trim(),
          description: input.description ?? null,
          requiresExpiryDate: !!input.requiresExpiryDate,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: adminUserId,
          action: 'KYC_DOCUMENT_TYPE_CREATED',
          entityName: 'kyc_document_types',
          entityId: docType.id,
          newValues: {
            typeCode: docType.typeCode,
            typeName: docType.typeName,
            requiresExpiryDate: docType.requiresExpiryDate,
          },
          ipAddress: ctx.ipAddress || null,
          userAgent: ctx.userAgent || null,
        },
      });

      return docType;
    });

    return {
      id: created.id.toString(),
      typeCode: created.typeCode,
      typeName: created.typeName,
      description: created.description,
      requiresExpiryDate: created.requiresExpiryDate,
      isActive: created.isActive,
      createdAt: created.createdAt.toISOString(),
    };
  }

  public async listRules(filter?: {
    roleName?: string;
    profileType?: string;
    isActive?: boolean;
  }) {
    const rules = await prisma.kycRequirementRule.findMany({
      where: {
        ...(filter?.roleName ? { roleName: filter.roleName } : {}),
        ...(filter?.profileType ? { profileType: filter.profileType.toUpperCase() } : {}),
        ...(filter?.isActive !== undefined ? { isActive: filter.isActive } : {}),
      },
      include: { documentType: true },
      orderBy: [{ roleName: 'asc' }, { profileType: 'asc' }, { id: 'asc' }],
    });

    return rules.map((r) => ({
      id: r.id.toString(),
      roleName: r.roleName,
      profileType: r.profileType,
      documentTypeId: r.documentTypeId.toString(),
      documentTypeCode: r.documentType.typeCode,
      documentTypeName: r.documentType.typeName,
      isMandatory: r.isMandatory,
      validityDays: r.validityDays,
      isActive: r.isActive,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));
  }

  public async upsertRule(
    adminUserIdStr: string,
    input: {
      roleName: string;
      profileType: string;
      documentTypeId: string | number;
      isMandatory: boolean;
      validityDays?: number | null;
      isActive?: boolean;
    },
    ctx: AdminContextInfo = {}
  ) {
    const adminUserId = BigInt(adminUserIdStr);
    const documentTypeId = BigInt(input.documentTypeId);
    const profileType = (input.profileType || 'DEFAULT').trim().toUpperCase();

    const docType = await prisma.kycDocumentType.findUnique({
      where: { id: documentTypeId },
    });
    if (!docType || !docType.isActive) {
      throw new NotFoundError('KYC document type not found or inactive.');
    }

    const rule = await prisma.$transaction(async (tx) => {
      const existing = await tx.kycRequirementRule.findUnique({
        where: {
          roleName_profileType_documentTypeId: {
            roleName: input.roleName,
            profileType,
            documentTypeId,
          },
        },
      });

      const saved = existing
        ? await tx.kycRequirementRule.update({
            where: { id: existing.id },
            data: {
              isMandatory: input.isMandatory,
              validityDays: input.validityDays ?? null,
              isActive: input.isActive ?? true,
            },
            include: { documentType: true },
          })
        : await tx.kycRequirementRule.create({
            data: {
              roleName: input.roleName,
              profileType,
              documentTypeId,
              isMandatory: input.isMandatory,
              validityDays: input.validityDays ?? null,
              isActive: input.isActive ?? true,
            },
            include: { documentType: true },
          });

      await tx.auditLog.create({
        data: {
          actorUserId: adminUserId,
          action: existing ? 'KYC_RULE_UPDATED' : 'KYC_RULE_CREATED',
          entityName: 'kyc_requirement_rules',
          entityId: saved.id,
          oldValues: existing
            ? {
                isMandatory: existing.isMandatory,
                validityDays: existing.validityDays,
                isActive: existing.isActive,
              }
            : undefined,
          newValues: {
            roleName: saved.roleName,
            profileType: saved.profileType,
            documentTypeCode: docType.typeCode,
            isMandatory: saved.isMandatory,
            validityDays: saved.validityDays,
            isActive: saved.isActive,
          },
          ipAddress: ctx.ipAddress || null,
          userAgent: ctx.userAgent || null,
        },
      });

      return saved;
    });

    return {
      id: rule.id.toString(),
      roleName: rule.roleName,
      profileType: rule.profileType,
      documentTypeId: rule.documentTypeId.toString(),
      documentTypeCode: rule.documentType.typeCode,
      documentTypeName: rule.documentType.typeName,
      isMandatory: rule.isMandatory,
      validityDays: rule.validityDays,
      isActive: rule.isActive,
      createdAt: rule.createdAt.toISOString(),
      updatedAt: rule.updatedAt.toISOString(),
    };
  }

  public async updateRule(
    adminUserIdStr: string,
    ruleIdStr: string,
    input: {
      isMandatory?: boolean;
      validityDays?: number | null;
      isActive?: boolean;
    },
    ctx: AdminContextInfo = {}
  ) {
    const adminUserId = BigInt(adminUserIdStr);
    const ruleId = BigInt(ruleIdStr);

    const existing = await prisma.kycRequirementRule.findUnique({
      where: { id: ruleId },
      include: { documentType: true },
    });
    if (!existing) {
      throw new NotFoundError('KYC requirement rule not found.');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.kycRequirementRule.update({
        where: { id: ruleId },
        data: {
          ...(input.isMandatory !== undefined ? { isMandatory: input.isMandatory } : {}),
          ...(input.validityDays !== undefined ? { validityDays: input.validityDays } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
        include: { documentType: true },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: adminUserId,
          action: 'KYC_RULE_UPDATED',
          entityName: 'kyc_requirement_rules',
          entityId: ruleId,
          oldValues: {
            isMandatory: existing.isMandatory,
            validityDays: existing.validityDays,
            isActive: existing.isActive,
          },
          newValues: {
            isMandatory: saved.isMandatory,
            validityDays: saved.validityDays,
            isActive: saved.isActive,
          },
          ipAddress: ctx.ipAddress || null,
          userAgent: ctx.userAgent || null,
        },
      });

      return saved;
    });

    return {
      id: updated.id.toString(),
      roleName: updated.roleName,
      profileType: updated.profileType,
      documentTypeId: updated.documentTypeId.toString(),
      documentTypeCode: updated.documentType.typeCode,
      documentTypeName: updated.documentType.typeName,
      isMandatory: updated.isMandatory,
      validityDays: updated.validityDays,
      isActive: updated.isActive,
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  public async deleteRule(adminUserIdStr: string, ruleIdStr: string, ctx: AdminContextInfo = {}) {
    const adminUserId = BigInt(adminUserIdStr);
    const ruleId = BigInt(ruleIdStr);

    const existing = await prisma.kycRequirementRule.findUnique({
      where: { id: ruleId },
    });
    if (!existing) {
      throw new NotFoundError('KYC requirement rule not found.');
    }

    await prisma.$transaction(async (tx) => {
      await tx.kycRequirementRule.delete({ where: { id: ruleId } });
      await tx.auditLog.create({
        data: {
          actorUserId: adminUserId,
          action: 'KYC_RULE_DELETED',
          entityName: 'kyc_requirement_rules',
          entityId: ruleId,
          oldValues: {
            roleName: existing.roleName,
            profileType: existing.profileType,
            documentTypeId: existing.documentTypeId.toString(),
          },
          ipAddress: ctx.ipAddress || null,
          userAgent: ctx.userAgent || null,
        },
      });
    });

    return { deleted: true, id: ruleIdStr };
  }

  /**
   * Returns unified admin verification queue counts across all platform entities.
   */
  public async getVerificationQueueSummary() {
    const [pendingPartners, pendingVehicles, pendingDrivers, pendingWorkers] = await Promise.all([
      prisma.partnerProfile.count({ where: { approvalStatus: 'PENDING' } }),
      prisma.vehicle.count({ where: { verificationStatus: 'PENDING' } }),
      prisma.driverProfile.count({ where: { approvalStatus: 'PENDING' } }),
      prisma.workerProfile.count({ where: { approvalStatus: 'PENDING' } }),
    ]);

    return {
      pendingPartners,
      pendingVehicles,
      pendingDrivers,
      pendingWorkers,
      totalPending: pendingPartners + pendingVehicles + pendingDrivers + pendingWorkers,
    };
  }

  public async listPermissions() {
    const perms = await prisma.permission.findMany({ orderBy: { permissionCode: 'asc' } });
    return perms.map((p) => ({
      id: p.id.toString(),
      permissionCode: p.permissionCode,
      description: p.description,
    }));
  }

  public async assignPermissionToRole(
    adminUserIdStr: string,
    roleIdStr: string,
    permissionCode: string
  ) {
    let roleId: bigint;
    try {
      roleId = BigInt(roleIdStr);
    } catch {
      throw new BadRequestError('Invalid role ID.');
    }

    const role = await prisma.role.findUnique({ where: { id: roleId } });
    if (!role) throw new NotFoundError('Role not found.');

    const perm = await prisma.permission.findUnique({
      where: { permissionCode: permissionCode.trim() },
    });
    if (!perm) throw new NotFoundError(`Permission '${permissionCode}' not found.`);

    const mapping = await prisma.$transaction(async (tx) => {
      const existing = await tx.rolePermission.findUnique({
        where: { roleId_permissionId: { roleId, permissionId: perm.id } },
      });
      if (existing) return existing;

      const created = await tx.rolePermission.create({
        data: { roleId, permissionId: perm.id },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: BigInt(adminUserIdStr),
          action: 'ROLE_PERMISSION_ASSIGNED',
          entityName: 'role_permissions',
          entityId: created.id,
          newValues: { roleName: role.roleName, permissionCode: perm.permissionCode },
        },
      });

      return created;
    });

    return {
      id: mapping.id.toString(),
      roleName: role.roleName,
      permissionCode: perm.permissionCode,
    };
  }

  /**
   * Evaluates live database-configured KYC requirement rules for any platform entity
   * (PARTNER, DRIVER, WORKER, VEHICLE). If no active DB rules exist for that role/profileType,
   * returns isValid = true (preserving static/module-level KYC gatekeepers).
   */
  public async validateDynamicRulesForEntity(
    roleName: 'PARTNER' | 'DRIVER' | 'WORKER' | 'VEHICLE',
    profileType: string,
    documents: Array<{
      id?: bigint | string | number;
      documentType: string;
      verificationStatus: string;
      expiryDate?: Date | string | null;
      uploadedAt?: Date | string;
    }>
  ): Promise<{
    isValid: boolean;
    missingTypes: string[];
    unverifiedTypes: string[];
    expiredTypes: string[];
    reasons: string[];
  }> {
    const normalizedProfile = (profileType || 'DEFAULT').trim().toUpperCase();
    const rules = await prisma.kycRequirementRule.findMany({
      where: {
        roleName,
        isActive: true,
        profileType: { in: [normalizedProfile, 'DEFAULT'] },
        documentType: { isActive: true },
      },
      include: { documentType: true },
    });

    if (rules.length === 0) {
      return {
        isValid: true,
        missingTypes: [],
        unverifiedTypes: [],
        expiredTypes: [],
        reasons: [],
      };
    }

    const latestByType = new Map<string, (typeof documents)[0]>();
    for (const doc of documents) {
      const existing = latestByType.get(doc.documentType);
      if (!existing) {
        latestByType.set(doc.documentType, doc);
        continue;
      }
      const existingTime = existing.uploadedAt ? new Date(existing.uploadedAt).getTime() : 0;
      const docTime = doc.uploadedAt ? new Date(doc.uploadedAt).getTime() : 0;
      const existingId = existing.id ? BigInt(existing.id) : 0n;
      const docId = doc.id ? BigInt(doc.id) : 0n;
      if (docTime > existingTime || (docTime === existingTime && docId > existingId)) {
        latestByType.set(doc.documentType, doc);
      }
    }

    const missingTypes: string[] = [];
    const unverifiedTypes: string[] = [];
    const expiredTypes: string[] = [];
    const reasons: string[] = [];

    for (const rule of rules) {
      if (!rule.isMandatory) continue;
      const code = rule.documentType.typeCode;
      const doc = latestByType.get(code);

      if (!doc) {
        missingTypes.push(code);
        reasons.push(`Missing mandatory dynamic KYC document: ${code}`);
        continue;
      }

      if (doc.verificationStatus !== 'VERIFIED') {
        unverifiedTypes.push(code);
        reasons.push(`Dynamic KYC document ${code} is not VERIFIED (status: ${doc.verificationStatus})`);
        continue;
      }

      if (doc.expiryDate) {
        const evalRes = DateUtil.evaluateCalendarExpiry(doc.expiryDate);
        if (evalRes.isExpired) {
          expiredTypes.push(code);
          reasons.push(`Dynamic KYC document ${code} has expired`);
        }
      }
    }

    return {
      isValid: missingTypes.length === 0 && unverifiedTypes.length === 0 && expiredTypes.length === 0,
      missingTypes,
      unverifiedTypes,
      expiredTypes,
      reasons,
    };
  }
}

export const kycConfigService = new KycConfigService();
export const databasePartnerKycPolicyProvider = new DatabasePartnerKycPolicyProvider();
export const databaseWorkerKycPolicyProvider = new DatabaseWorkerKycPolicyProvider();
