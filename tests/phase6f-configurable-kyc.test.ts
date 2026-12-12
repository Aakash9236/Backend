import request from 'supertest';
import app from '../src/app';
import { prisma } from '../src/config/db.config';
import { TokenUtil } from '../src/common/utils/token.util';
import { UserRole } from '../src/common/constants';

describe('Phase 6F: Configurable KYC Rules, Permissions & Verification Queues', () => {
  const MOB_SUPER_ADMIN = '+919988000001';
  const MOB_PARTNER = '+919988000002';
  const MOB_PLAIN_ADMIN = '+919988000003';
  const MOB_WORKER = '+919988000004';

  let superAdminToken: string;
  let plainAdminToken: string;
  let partnerUserId: bigint;
  let partnerProfileId: string;
  let workerProfileId: string;
  let createdDocTypeId: string;
  let createdCustomDocTypeId: string;
  let createdRuleId: string;

  async function setupUser(mobileNumber: string, roles: string[], activeRole: string) {
    let user = await prisma.user.findUnique({ where: { mobileNumber } });
    if (!user) {
      user = await prisma.user.create({
        data: { mobileNumber, accountStatus: 'ACTIVE', isMobileVerified: true },
      });
    }
    for (const rName of roles) {
      let role = await prisma.role.findUnique({ where: { roleName: rName } });
      if (!role) {
        role = await prisma.role.create({ data: { roleName: rName } });
      }
      await prisma.userRole.upsert({
        where: { userId_roleId: { userId: user.id, roleId: role.id } },
        create: { userId: user.id, roleId: role.id },
        update: {},
      });
    }
    const session = await prisma.userSession.create({
      data: {
        userId: user.id,
        refreshTokenHash: TokenUtil.hashToken(TokenUtil.generateRefreshToken()),
        expiresAt: TokenUtil.calculateExpiryDate('7d'),
      },
    });
    const token = TokenUtil.generateAccessToken({
      userId: user.id.toString(),
      mobileNumber: user.mobileNumber,
      roles,
      activeRole,
      sessionId: session.id.toString(),
    });
    return { user, token };
  }

  async function cleanup() {
    const mobiles = [MOB_SUPER_ADMIN, MOB_PARTNER, MOB_PLAIN_ADMIN, MOB_WORKER];
    const users = await prisma.user.findMany({
      where: { mobileNumber: { in: mobiles } },
      select: { id: true },
    });
    const ids = users.map((u) => u.id);

    const adminRole = await prisma.role.findUnique({ where: { roleName: 'ADMIN' } });
    const perm = await prisma.permission.findUnique({ where: { permissionCode: 'kyc:rules:manage' } });
    if (adminRole && perm) {
      await prisma.rolePermission.deleteMany({
        where: { roleId: adminRole.id, permissionId: perm.id },
      });
    }

    await prisma.kycRequirementRule.deleteMany({
      where: { documentType: { typeCode: { in: ['PAN', 'CUSTOM_TRADE_LIC', 'WORKER_POLICE_CLEAR'] } } },
    });
    await prisma.kycDocumentType.deleteMany({
      where: { typeCode: { in: ['PAN', 'CUSTOM_TRADE_LIC', 'WORKER_POLICE_CLEAR'] } },
    });

    if (ids.length > 0) {
      await prisma.workerDocument.deleteMany({ where: { worker: { userId: { in: ids } } } });
      await prisma.workerAvailability.deleteMany({ where: { worker: { userId: { in: ids } } } });
      await prisma.workerProfile.deleteMany({ where: { userId: { in: ids } } });
      await prisma.partnerDocument.deleteMany({
        where: { partner: { userId: { in: ids } } },
      });
      await prisma.partnerProfile.deleteMany({ where: { userId: { in: ids } } });
      await prisma.auditLog.deleteMany({ where: { actorUserId: { in: ids } } });
      await prisma.userSession.deleteMany({ where: { userId: { in: ids } } });
      await prisma.userRole.deleteMany({ where: { userId: { in: ids } } });
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    }
  }

  beforeAll(async () => {
    await cleanup();
    const sa = await setupUser(MOB_SUPER_ADMIN, [UserRole.SUPER_ADMIN, UserRole.ADMIN], UserRole.SUPER_ADMIN);
    superAdminToken = sa.token;

    const adm = await setupUser(MOB_PLAIN_ADMIN, [UserRole.ADMIN], UserRole.ADMIN);
    plainAdminToken = adm.token;

    const p = await setupUser(MOB_PARTNER, [UserRole.PARTNER], UserRole.PARTNER);
    partnerUserId = p.user.id;
    const prof = await prisma.partnerProfile.create({
      data: {
        userId: partnerUserId,
        profileType: 'BUSINESS',
        legalName: 'Dynamic KYC Test Enterprise',
        businessName: 'DynKYC',
        approvalStatus: 'PENDING',
      },
    });
    partnerProfileId = prof.id.toString();

    const w = await setupUser(MOB_WORKER, [UserRole.WORKER], UserRole.WORKER);
    const wProf = await prisma.workerProfile.create({
      data: {
        userId: w.user.id,
        firstName: 'DynWorker',
        lastName: 'KycTest',
        workerType: 'TECHNICIAN',
        submissionStatus: 'SUBMITTED',
        approvalStatus: 'PENDING',
      },
    });
    workerProfileId = wProf.id.toString();
  });

  afterAll(async () => {
    await cleanup();
  });

  it('enforce requirePermission: plain ADMIN without kyc:rules:manage receives 403 before grant and 201 after grant', async () => {
    const deniedRes = await request(app)
      .post('/api/v1/admin/kyc-document-types')
      .set('Authorization', `Bearer ${plainAdminToken}`)
      .send({
        typeCode: 'CUSTOM_TRADE_LIC',
        typeName: 'Municipal Trade License',
        requiresExpiryDate: false,
      });
    expect(deniedRes.status).toBe(403);

    const adminRole = await prisma.role.findUnique({ where: { roleName: 'ADMIN' } });
    const assignRes = await request(app)
      .post(`/api/v1/admin/roles/${adminRole!.id.toString()}/permissions`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ permissionCode: 'kyc:rules:manage' });
    expect(assignRes.status).toBe(200);

    const allowedRes = await request(app)
      .post('/api/v1/admin/kyc-document-types')
      .set('Authorization', `Bearer ${plainAdminToken}`)
      .send({
        typeCode: 'CUSTOM_TRADE_LIC',
        typeName: 'Municipal Trade License',
        requiresExpiryDate: false,
      });
    expect(allowedRes.status).toBe(201);
    createdCustomDocTypeId = allowedRes.body.data.id;

    // Verify Migration 017 allows custom document types on partner_documents
    const customDoc = await prisma.partnerDocument.create({
      data: {
        partnerId: BigInt(partnerProfileId),
        documentType: 'CUSTOM_TRADE_LIC',
        documentStorageKey: 'private/partners/custom_trade_lic.pdf',
        verificationStatus: 'VERIFIED',
      },
    });
    expect(customDoc.documentType).toBe('CUSTOM_TRADE_LIC');
  });

  it('GET /api/v1/admin/verification-queues/summary returns live pending counts', async () => {
    const res = await request(app)
      .get('/api/v1/admin/verification-queues/summary')
      .set('Authorization', `Bearer ${superAdminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.pendingPartners).toBeGreaterThanOrEqual(1);
    expect(typeof res.body.data.totalPending).toBe('number');
  });

  it('should create custom KYC document type and mandatory rule, dynamically blocking partner approval until uploaded & verified', async () => {
    // 1. Create custom document type (PAN)
    const dtRes = await request(app)
      .post('/api/v1/admin/kyc-document-types')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        typeCode: 'PAN',
        typeName: 'Permanent Account Number Card',
        requiresExpiryDate: false,
      });
    expect(dtRes.status).toBe(201);
    createdDocTypeId = dtRes.body.data.id;

    // 2. Add mandatory KYC rule for PARTNER BUSINESS
    const ruleRes = await request(app)
      .post('/api/v1/admin/kyc-rules')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        roleName: 'PARTNER',
        profileType: 'BUSINESS',
        documentTypeId: createdDocTypeId,
        isMandatory: true,
      });
    expect(ruleRes.status).toBe(201);
    createdRuleId = ruleRes.body.data.id;

    // 3. Attempting to approve partner without PAN must dynamically fail
    const blockedApprove = await request(app)
      .patch(`/api/v1/admin/partners/${partnerProfileId}/approve`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(blockedApprove.status).toBe(400);
    expect(blockedApprove.body.message).toMatch(/PAN|KYC/i);

    // 4. Upload and verify the required document -> approval now succeeds!
    const doc = await prisma.partnerDocument.create({
      data: {
        partnerId: BigInt(partnerProfileId),
        documentType: 'PAN',
        documentStorageKey: 'private/partners/pan_test.pdf',
        verificationStatus: 'VERIFIED',
      },
    });
    expect(doc.id).toBeDefined();

    const okApprove = await request(app)
      .patch(`/api/v1/admin/partners/${partnerProfileId}/approve`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(okApprove.status).toBe(200);
    expect(okApprove.body.data.approvalStatus).toBe('APPROVED');
  });

  it('should list KYC rules, update rule, and assign granular permission to role', async () => {
    const listRes = await request(app)
      .get('/api/v1/admin/kyc-rules?roleName=PARTNER')
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.some((r: any) => r.id === createdRuleId)).toBe(true);

    const updRes = await request(app)
      .patch(`/api/v1/admin/kyc-rules/${createdRuleId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ isActive: false });
    expect(updRes.status).toBe(200);
    expect(updRes.body.data.isActive).toBe(false);

    const permsRes = await request(app)
      .get('/api/v1/admin/permissions')
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(permsRes.status).toBe(200);
    expect(permsRes.body.data.length).toBeGreaterThanOrEqual(1);

    const adminRole = await prisma.role.findUnique({ where: { roleName: 'ADMIN' } });
    const assignRes = await request(app)
      .post(`/api/v1/admin/roles/${adminRole!.id.toString()}/permissions`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ permissionCode: 'kyc:rules:manage' });
    expect(assignRes.status).toBe(200);
  });

  it('should dynamically validate WORKER KYC rules when configured in DB', async () => {
    const dtRes = await request(app)
      .post('/api/v1/admin/kyc-document-types')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        typeCode: 'WORKER_POLICE_CLEAR',
        typeName: 'Police Clearance Certificate',
        requiresExpiryDate: false,
      });
    expect(dtRes.status).toBe(201);

    const ruleRes = await request(app)
      .post('/api/v1/admin/kyc-rules')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        roleName: 'WORKER',
        profileType: 'TECHNICIAN',
        documentTypeId: dtRes.body.data.id,
        isMandatory: true,
      });
    expect(ruleRes.status).toBe(201);

    const { kycConfigService } = await import('../src/modules/admin/services/kyc-config.service');

    const failCheck = await kycConfigService.validateDynamicRulesForEntity('WORKER', 'TECHNICIAN', []);
    expect(failCheck.isValid).toBe(false);
    expect(failCheck.reasons.join(' ')).toMatch(/WORKER_POLICE_CLEAR/);

    const passCheck = await kycConfigService.validateDynamicRulesForEntity('WORKER', 'TECHNICIAN', [
      { documentType: 'WORKER_POLICE_CLEAR', verificationStatus: 'VERIFIED' },
    ]);
    expect(passCheck.isValid).toBe(true);

    const approveBlocked = await request(app)
      .post(`/api/v1/admin/workers/${workerProfileId}/approve`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({});
    expect(approveBlocked.status).toBe(400);
  });
});
