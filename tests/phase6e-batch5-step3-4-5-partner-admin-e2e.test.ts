import request from 'supertest';
import app from '../src/app';
import { prisma } from '../src/config/db.config';
import { TokenUtil } from '../src/common/utils/token.util';
import { UserRole } from '../src/common/constants';

describe('Phase 6E Batch 5 — Steps 3, 4 & 5: Partner Workers, Admin Governance & Full E2E Integration', () => {
  const MOB_PARTNER_A = '+919977000001';
  const MOB_PARTNER_B = '+919977000002';
  const MOB_WORKER_1 = '+919977000003';
  const MOB_WORKER_2 = '+919977000004';
  const MOB_ADMIN = '+919977000005';
  const MOB_ADMIN_WORKER = '+919977000006';

  let partnerAUserId: bigint;
  let partnerAToken: string;

  let partnerBUserId: bigint;
  let partnerBToken: string;

  let worker1UserId: bigint;
  let worker1Token: string;
  let worker1ProfileId: string;

  let worker2UserId: bigint;
  let worker2Token: string;
  let worker2ProfileId: string;

  let adminUserId: bigint;
  let adminToken: string;

  let adminWorkerUserId: bigint;
  let adminWorkerToken: string;
  let adminWorkerProfileId: string;

  let categoryId: bigint;
  const createdUserIds: bigint[] = [];

  async function setupUser(
    mobileNumber: string,
    roleNames: string[],
    activeRole: string
  ) {
    let user = await prisma.user.findUnique({ where: { mobileNumber } });
    if (!user) {
      user = await prisma.user.create({
        data: {
          mobileNumber,
          accountStatus: 'ACTIVE',
          isMobileVerified: true,
        },
      });
    }
    createdUserIds.push(user.id);

    for (const rName of roleNames) {
      let role = await prisma.role.findUnique({ where: { roleName: rName } });
      if (!role) {
        role = await prisma.role.create({
          data: { roleName: rName, description: `${rName} role` },
        });
      }
      const existing = await prisma.userRole.findUnique({
        where: { userId_roleId: { userId: user.id, roleId: role.id } },
      });
      if (!existing) {
        await prisma.userRole.create({
          data: { userId: user.id, roleId: role.id },
        });
      }
    }

    const rawRefresh = TokenUtil.generateRefreshToken();
    const session = await prisma.userSession.create({
      data: {
        userId: user.id,
        refreshTokenHash: TokenUtil.hashToken(rawRefresh),
        expiresAt: TokenUtil.calculateExpiryDate('30d'),
      },
    });

    const token = TokenUtil.generateAccessToken({
      userId: user.id.toString(),
      mobileNumber: user.mobileNumber,
      roles: roleNames,
      activeRole,
      sessionId: session.id.toString(),
    });

    return { user, token };
  }

  async function cleanup() {
    const testMobiles = [
      MOB_PARTNER_A,
      MOB_PARTNER_B,
      MOB_WORKER_1,
      MOB_WORKER_2,
      MOB_ADMIN,
      MOB_ADMIN_WORKER,
    ];
    const users = await prisma.user.findMany({
      where: { mobileNumber: { in: testMobiles } },
      select: { id: true },
    });
    const ids = users.map((u) => u.id);
    if (ids.length === 0) return;

    await prisma.workerPartnerAffiliation.deleteMany({
      where: {
        OR: [{ worker: { userId: { in: ids } } }, { partner: { userId: { in: ids } } }],
      },
    });
    await prisma.workerInvitation.deleteMany({
      where: {
        OR: [
          { partner: { userId: { in: ids } } },
          { invitedMobile: { in: testMobiles } },
          { workerUserId: { in: ids } },
        ],
      },
    });
    await prisma.workerAvailability.deleteMany({
      where: { worker: { userId: { in: ids } } },
    });
    await prisma.workerSkill.deleteMany({
      where: { worker: { userId: { in: ids } } },
    });
    await prisma.workerDocument.deleteMany({
      where: { worker: { userId: { in: ids } } },
    });
    await prisma.workerProfile.deleteMany({
      where: { userId: { in: ids } },
    });
    await prisma.partnerProfile.deleteMany({
      where: { userId: { in: ids } },
    });
    await prisma.userSession.deleteMany({
      where: { userId: { in: ids } },
    });
    await prisma.auditLog.deleteMany({
      where: { actorUserId: { in: ids } },
    });
    await prisma.userRole.deleteMany({
      where: { userId: { in: ids } },
    });
    await prisma.user.deleteMany({
      where: { id: { in: ids } },
    });
  }

  beforeAll(async () => {
    await cleanup();

    let cat = await prisma.serviceCategory.findUnique({ where: { categoryCode: 'PLUMB_E2E' } });
    if (!cat) {
      cat = await prisma.serviceCategory.create({
        data: {
          categoryCode: 'PLUMB_E2E',
          categoryName: 'Plumbing & Pipe Fitting',
          isActive: true,
        },
      });
    }
    categoryId = cat.id;

    // Partner A (Approved)
    const pA = await setupUser(MOB_PARTNER_A, [UserRole.PARTNER], UserRole.PARTNER);
    partnerAUserId = pA.user.id;
    partnerAToken = pA.token;
    await prisma.partnerProfile.create({
      data: {
        userId: partnerAUserId,
        profileType: 'BUSINESS',
        legalName: 'Partner Alpha Movers Pvt Ltd',
        businessName: 'Alpha Movers',
        approvalStatus: 'APPROVED',
      },
    });

    // Partner B (Approved - for cross-tenant IDOR tests)
    const pB = await setupUser(MOB_PARTNER_B, [UserRole.PARTNER], UserRole.PARTNER);
    partnerBUserId = pB.user.id;
    partnerBToken = pB.token;
    await prisma.partnerProfile.create({
      data: {
        userId: partnerBUserId,
        profileType: 'INDIVIDUAL',
        legalName: 'Partner Beta Logistics',
        businessName: 'Beta Logistics',
        approvalStatus: 'APPROVED',
      },
    });

    // Worker 1 (has both CUSTOMER and WORKER roles for multi-role verification)
    const w1 = await setupUser(MOB_WORKER_1, [UserRole.CUSTOMER, UserRole.WORKER], UserRole.WORKER);
    worker1UserId = w1.user.id;
    worker1Token = w1.token;

    // Worker 2 (for rejection/suspension/resubmission flows)
    const w2 = await setupUser(MOB_WORKER_2, [UserRole.WORKER], UserRole.WORKER);
    worker2UserId = w2.user.id;
    worker2Token = w2.token;

    // Pure Admin
    const adm = await setupUser(MOB_ADMIN, [UserRole.ADMIN], UserRole.ADMIN);
    adminUserId = adm.user.id;
    adminToken = adm.token;

    // Admin who also holds a WORKER profile (self-approval test)
    const admW = await setupUser(MOB_ADMIN_WORKER, [UserRole.ADMIN, UserRole.WORKER], UserRole.ADMIN);
    adminWorkerUserId = admW.user.id;
    adminWorkerToken = admW.token;
    const admWp = await prisma.workerProfile.create({
      data: {
        userId: adminWorkerUserId,
        firstName: 'AdminSelf',
        lastName: 'Worker',
        workerType: 'HELPER',
        approvalStatus: 'PENDING',
        submissionStatus: 'SUBMITTED',
      },
    });
    adminWorkerProfileId = admWp.id.toString();
  });

  afterAll(async () => {
    await cleanup();
  });

  // ==========================================================================
  // 1. Mounted Route Verification & Worker Onboarding via App
  // ==========================================================================
  describe('1. Mounted Worker Routes & KYC Setup', () => {
    let worker1DocId: string;
    let worker1SkillId: string;

    it('should provision and update worker 1 profile via /api/v1/workers/me', async () => {
      const meRes = await request(app)
        .get('/api/v1/workers/me')
        .set('Authorization', `Bearer ${worker1Token}`);
      expect(meRes.status).toBe(200);
      worker1ProfileId = meRes.body.data.id;

      const updRes = await request(app)
        .put('/api/v1/workers/me')
        .set('Authorization', `Bearer ${worker1Token}`)
        .send({
          firstName: 'Suresh',
          lastName: 'Patel',
          dateOfBirth: '1993-06-15',
          gender: 'MALE',
          workerType: 'HELPER',
          experienceYears: 3,
        });
      expect(updRes.status).toBe(200);
      expect(updRes.body.data.firstName).toBe('Suresh');
    });

    it('should upload mandatory documents (IDENTITY_PROOF & PROFILE_PHOTO) and add skill for Worker 1', async () => {
      const pdfBuf = Buffer.from('%PDF-1.4 valid id proof');
      const pngBuf = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        'base64'
      );

      const idRes = await request(app)
        .post('/api/v1/workers/me/documents')
        .set('Authorization', `Bearer ${worker1Token}`)
        .field('documentType', 'IDENTITY_PROOF')
        .field('expiryDate', '2030-12-31')
        .attach('file', pdfBuf, 'id_proof.pdf');
      expect(idRes.status).toBe(201);
      worker1DocId = idRes.body.data.id;

      const photoRes = await request(app)
        .post('/api/v1/workers/me/documents')
        .set('Authorization', `Bearer ${worker1Token}`)
        .field('documentType', 'PROFILE_PHOTO')
        .attach('file', pngBuf, 'photo.png');
      expect(photoRes.status).toBe(201);

      const skillRes = await request(app)
        .post('/api/v1/workers/me/skills')
        .set('Authorization', `Bearer ${worker1Token}`)
        .send({ serviceCategoryId: categoryId.toString(), experienceYears: 3 });
      expect(skillRes.status).toBe(201);
      worker1SkillId = skillRes.body.data.id;

      const submitRes = await request(app)
        .post('/api/v1/workers/me/submit')
        .set('Authorization', `Bearer ${worker1Token}`);
      expect(submitRes.status).toBe(200);
      expect(submitRes.body.data.submissionStatus).toBe('SUBMITTED');
    });

    it('should verify /api/v1/admin/workers endpoints enforce ADMIN role', async () => {
      const denied = await request(app)
        .get('/api/v1/admin/workers')
        .set('Authorization', `Bearer ${partnerAToken}`);
      expect(denied.status).toBe(403);
    });

    it('should block worker approval before mandatory documents are verified (fail-closed)', async () => {
      const res = await request(app)
        .post(`/api/v1/admin/workers/${worker1ProfileId}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({});
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/KYC policy/i);
    });

    it('should allow admin to list pending queue, inspect dossier, stream document, verify docs & skills, and approve worker', async () => {
      const pendingRes = await request(app)
        .get('/api/v1/admin/workers/pending')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(pendingRes.status).toBe(200);
      expect(Array.isArray(pendingRes.body.data)).toBe(true);

      const dossierRes = await request(app)
        .get(`/api/v1/admin/workers/${worker1ProfileId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(dossierRes.status).toBe(200);
      expect(dossierRes.body.data.id).toBe(worker1ProfileId);
      const docs = dossierRes.body.data.documents;
      expect(docs.length).toBe(2);

      // Stream document binary as admin
      const streamRes = await request(app)
        .get(`/api/v1/admin/workers/documents/${worker1DocId}/file`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(streamRes.status).toBe(200);
      expect(streamRes.headers['x-content-type-options']).toBe('nosniff');

      // Verify all documents
      for (const doc of docs) {
        const vDocRes = await request(app)
          .post(`/api/v1/admin/workers/documents/${doc.id}/verify`)
          .set('Authorization', `Bearer ${adminToken}`);
        expect(vDocRes.status).toBe(200);
        expect(vDocRes.body.data.verificationStatus).toBe('VERIFIED');
      }

      // Verify skill
      const vSkillRes = await request(app)
        .post(`/api/v1/admin/workers/skills/${worker1SkillId}/verify`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(vSkillRes.status).toBe(200);
      expect(vSkillRes.body.data.verificationStatus).toBe('VERIFIED');

      // Now approve worker
      const approveRes = await request(app)
        .post(`/api/v1/admin/workers/${worker1ProfileId}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({});
      expect(approveRes.status).toBe(200);
      expect(approveRes.body.data.approvalStatus).toBe('APPROVED');
    });

    it('should block admin self-approval with 403 Forbidden', async () => {
      const res = await request(app)
        .post(`/api/v1/admin/workers/${adminWorkerProfileId}/approve`)
        .set('Authorization', `Bearer ${adminWorkerToken}`)
        .send({});
      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/cannot approve their own worker profile/i);
    });

    it('should reflect APPROVED & operational WORKER status in /api/v1/auth/me and /api/v1/users/roles', async () => {
      const authMeRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${worker1Token}`);
      expect(authMeRes.status).toBe(200);
      expect(authMeRes.body.data.roleStatus).toBeDefined();
      expect(authMeRes.body.data.roleStatus.role).toBe('WORKER');
      expect(authMeRes.body.data.roleStatus.approvalStatus).toBe('APPROVED');
      expect(authMeRes.body.data.roleStatus.isOperational).toBe(true);

      const userRolesRes = await request(app)
        .get('/api/v1/users/me/roles')
        .set('Authorization', `Bearer ${worker1Token}`);
      expect(userRolesRes.status).toBe(200);
      const ur = userRolesRes.body.data.find((r: any) => r.roleName === 'WORKER');
      expect(ur.status).toBe('APPROVED');
      expect(ur.isOperational).toBe(true);
    });
  });

  // ==========================================================================
  // 2. Partner Worker Invitations & Multi-Partner Affiliations (Step 3)
  // ==========================================================================
  describe('2. Partner Worker Management APIs (/api/v1/partners/workers)', () => {
    let invAId: string;
    let invBId: string;
    let affiliationAId: string;

    it('should block non-partner role from /api/v1/partners/workers', async () => {
      const res = await request(app)
        .get('/api/v1/partners/workers/invitations')
        .set('Authorization', `Bearer ${worker1Token}`);
      expect(res.status).toBe(403);
    });

    it('POST /partners/workers/invitations: Partner A invites Worker 1 and receives raw token', async () => {
      const res = await request(app)
        .post('/api/v1/partners/workers/invitations')
        .set('Authorization', `Bearer ${partnerAToken}`)
        .send({
          invitedMobile: MOB_WORKER_1,
          workerName: 'Suresh Patel',
          proposedRole: 'HELPER',
          notes: 'Shifting helper invitation',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.invitationStatus).toBe('PENDING');
      expect(res.body.data.invitationToken).toBeDefined();
      invAId = res.body.data.id;
    });

    it('POST /partners/workers/invitations: Partner B can independently invite same Worker 1', async () => {
      const res = await request(app)
        .post('/api/v1/partners/workers/invitations')
        .set('Authorization', `Bearer ${partnerBToken}`)
        .send({
          invitedMobile: MOB_WORKER_1,
          proposedRole: 'LOADER',
        });
      expect(res.status).toBe(201);
      invBId = res.body.data.id;
    });

    it('GET /partners/workers/invitations & resend & cross-partner IDOR block', async () => {
      const listRes = await request(app)
        .get('/api/v1/partners/workers/invitations?status=PENDING')
        .set('Authorization', `Bearer ${partnerAToken}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.data.some((i: any) => i.id === invAId)).toBe(true);

      // Cross-partner IDOR check
      const idorRes = await request(app)
        .get(`/api/v1/partners/workers/invitations/${invAId}`)
        .set('Authorization', `Bearer ${partnerBToken}`);
      expect(idorRes.status).toBe(403);

      // Resend rotates token
      const resendRes = await request(app)
        .post(`/api/v1/partners/workers/invitations/${invAId}/resend`)
        .set('Authorization', `Bearer ${partnerAToken}`);
      expect(resendRes.status).toBe(200);
      expect(resendRes.body.data.resendCount).toBe(1);
      expect(resendRes.body.data.invitationToken).toBeDefined();
    });

    it('Worker 1 accepts both Partner A & Partner B invitations (non-exclusive) and partners list/terminate', async () => {
      const accA = await request(app)
        .post(`/api/v1/workers/me/invitations/${invAId}/accept`)
        .set('Authorization', `Bearer ${worker1Token}`)
        .send({});
      expect(accA.status).toBe(200);
      affiliationAId = accA.body.data.affiliationId;

      const accB = await request(app)
        .post(`/api/v1/workers/me/invitations/${invBId}/accept`)
        .set('Authorization', `Bearer ${worker1Token}`)
        .send({});
      expect(accB.status).toBe(200);

      // Partner A lists affiliated workers (privacy: no private KYC doc paths exposed)
      const listAffRes = await request(app)
        .get('/api/v1/partners/workers/affiliations?status=ACTIVE')
        .set('Authorization', `Bearer ${partnerAToken}`);
      expect(listAffRes.status).toBe(200);
      expect(listAffRes.body.data.length).toBeGreaterThanOrEqual(1);
      expect(listAffRes.body.data[0].documents).toBeUndefined();

      const detailRes = await request(app)
        .get(`/api/v1/partners/workers/affiliations/${affiliationAId}`)
        .set('Authorization', `Bearer ${partnerAToken}`);
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.data.id).toBe(affiliationAId);

      // Partner B cannot terminate Partner A's affiliation
      const crossTermRes = await request(app)
        .post(`/api/v1/partners/workers/affiliations/${affiliationAId}/terminate`)
        .set('Authorization', `Bearer ${partnerBToken}`)
        .send({ reason: 'Unauthorized attempt' });
      expect(crossTermRes.status).toBe(403);

      // Partner A terminates affiliation with mandatory reason
      const termRes = await request(app)
        .post(`/api/v1/partners/workers/affiliations/${affiliationAId}/terminate`)
        .set('Authorization', `Bearer ${partnerAToken}`)
        .send({ reason: 'Seasonal fleet restructuring' });
      expect(termRes.status).toBe(200);
      expect(termRes.body.data.affiliationStatus).toBe('TERMINATED');
    });

    it('POST /partners/workers/invitations/:id/revoke revokes pending invitation', async () => {
      const inv2 = await request(app)
        .post('/api/v1/partners/workers/invitations')
        .set('Authorization', `Bearer ${partnerAToken}`)
        .send({ invitedMobile: MOB_WORKER_2 });
      expect(inv2.status).toBe(201);

      const revokeRes = await request(app)
        .post(`/api/v1/partners/workers/invitations/${inv2.body.data.id}/revoke`)
        .set('Authorization', `Bearer ${partnerAToken}`)
        .send({ reason: 'Position filled' });
      expect(revokeRes.status).toBe(200);
      expect(revokeRes.body.data.invitationStatus).toBe('REVOKED');
    });
  });

  // ==========================================================================
  // 3. Admin Suspend, Reactivate, Document Reject & Worker Reject (Step 4)
  // ==========================================================================
  describe('3. Admin Governance Lifecycle (Suspend, Reactivate, Reject)', () => {
    it('should suspend approved worker, force offline, update auth operational status, then reactivate', async () => {
      // Worker goes online first
      const onlineRes = await request(app)
        .post('/api/v1/workers/me/duty-status')
        .set('Authorization', `Bearer ${worker1Token}`)
        .send({ isOnline: true, latitude: 12.9716, longitude: 77.5946 });
      expect(onlineRes.status).toBe(200);
      expect(onlineRes.body.data.isOnline).toBe(true);

      // Admin suspends Worker 1
      const suspendRes = await request(app)
        .post(`/api/v1/admin/workers/${worker1ProfileId}/suspend`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'Customer safety investigation' });
      expect(suspendRes.status).toBe(200);
      expect(suspendRes.body.data.approvalStatus).toBe('SUSPENDED');

      // Auth operational status must immediately be false
      const authMeRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${worker1Token}`);
      expect(authMeRes.status).toBe(200);
      expect(authMeRes.body.data.roleStatus.approvalStatus).toBe('SUSPENDED');
      expect(authMeRes.body.data.roleStatus.isOperational).toBe(false);

      // Worker 1 is forced offline
      const availRes = await request(app)
        .get('/api/v1/workers/me/availability')
        .set('Authorization', `Bearer ${worker1Token}`);
      expect(availRes.body.data.isOnline).toBe(false);

      // Admin reactivates Worker 1 (remains offline until explicit goOnline)
      const reactRes = await request(app)
        .post(`/api/v1/admin/workers/${worker1ProfileId}/reactivate`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(reactRes.status).toBe(200);
      expect(reactRes.body.data.approvalStatus).toBe('APPROVED');

      const availAfter = await request(app)
        .get('/api/v1/workers/me/availability')
        .set('Authorization', `Bearer ${worker1Token}`);
      expect(availAfter.body.data.isOnline).toBe(false);
    });

    it('should reject Worker 2 document, skill, and application with mandatory reasons', async () => {
      const me2 = await request(app)
        .get('/api/v1/workers/me')
        .set('Authorization', `Bearer ${worker2Token}`);
      worker2ProfileId = me2.body.data.id;

      await request(app)
        .put('/api/v1/workers/me')
        .set('Authorization', `Bearer ${worker2Token}`)
        .send({ firstName: 'Vikram', dateOfBirth: '1994-01-10', workerType: 'HELPER' });

      const docRes = await request(app)
        .post('/api/v1/workers/me/documents')
        .set('Authorization', `Bearer ${worker2Token}`)
        .field('documentType', 'IDENTITY_PROOF')
        .attach('file', Buffer.from('%PDF-1.4 blurry scan'), 'blurry.pdf');
      const docId = docRes.body.data.id;

      const skillRes = await request(app)
        .post('/api/v1/workers/me/skills')
        .set('Authorization', `Bearer ${worker2Token}`)
        .send({ serviceCategoryId: categoryId.toString(), experienceYears: 1 });
      const skillId = skillRes.body.data.id;

      await request(app)
        .post('/api/v1/workers/me/submit')
        .set('Authorization', `Bearer ${worker2Token}`);

      const rejDoc = await request(app)
        .post(`/api/v1/admin/workers/documents/${docId}/reject`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'Document image is blurry and unreadable.' });
      expect(rejDoc.status).toBe(200);
      expect(rejDoc.body.data.verificationStatus).toBe('REJECTED');

      const rejSkill = await request(app)
        .post(`/api/v1/admin/workers/skills/${skillId}/reject`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'Missing trade certification.' });
      expect(rejSkill.status).toBe(200);
      expect(rejSkill.body.data.verificationStatus).toBe('REJECTED');

      const rejWorker = await request(app)
        .post(`/api/v1/admin/workers/${worker2ProfileId}/reject`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'Please re-upload valid ID proof.' });
      expect(rejWorker.status).toBe(200);
      expect(rejWorker.body.data.approvalStatus).toBe('REJECTED');
    });
  });
});
