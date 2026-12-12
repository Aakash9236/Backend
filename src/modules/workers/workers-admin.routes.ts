import { Router } from 'express';
import { workerAdminController } from './workers-admin.controller';
import {
  requireAuth,
  requireRole,
  validateRequest,
} from '../../common/middlewares';
import { UserRole } from '../../common/constants';
import {
  adminApproveWorkerSchema,
  adminRejectWorkerSchema,
  adminSuspendWorkerSchema,
  adminRejectDocumentSchema,
  adminRejectSkillSchema,
  workerApplicationFilterQuerySchema,
} from './workers.validator';

const router = Router();

// All admin worker governance endpoints require authentication and ADMIN or SUPER_ADMIN role
router.use(requireAuth, requireRole(UserRole.ADMIN, UserRole.SUPER_ADMIN));

/**
 * @openapi
 * /api/v1/admin/workers:
 *   get:
 *     summary: List Worker Applications with Filters
 *     description: Retrieves paginated worker applications filterable by approvalStatus, submissionStatus, workerType, primaryCityId, and search query.
 *     tags:
 *       - Admin Workers
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: approvalStatus
 *         schema:
 *           type: string
 *           enum: [PENDING, APPROVED, REJECTED, SUSPENDED]
 *       - in: query
 *         name: submissionStatus
 *         schema:
 *           type: string
 *           enum: [DRAFT, SUBMITTED, UNDER_REVIEW, APPROVED, REJECTED]
 *       - in: query
 *         name: workerType
 *         schema:
 *           type: string
 *           enum: [HELPER, TECHNICIAN, SPECIALIST]
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           default: 1
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 20
 *     responses:
 *       200:
 *         description: Worker applications retrieved successfully
 */
router.get(
  '/',
  validateRequest({ query: workerApplicationFilterQuerySchema }),
  workerAdminController.listApplications
);

/**
 * @openapi
 * /api/v1/admin/workers/pending:
 *   get:
 *     summary: List Pending Worker Applications Queue
 *     description: Retrieves paginated list of worker applications awaiting approval.
 *     tags:
 *       - Admin Workers
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Pending applications retrieved successfully
 */
router.get(
  '/pending',
  validateRequest({ query: workerApplicationFilterQuerySchema }),
  workerAdminController.getPendingWorkers
);

/**
 * @openapi
 * /api/v1/admin/workers/{id}:
 *   get:
 *     summary: Get Full Worker Verification Dossier
 *     description: Retrieves comprehensive worker governance dossier including live KYC evaluation, documents, skills, and affiliations.
 *     tags:
 *       - Admin Workers
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Worker dossier retrieved successfully
 *       404:
 *         description: Worker profile not found
 */
router.get('/:id', workerAdminController.getWorkerDossier);

/**
 * @openapi
 * /api/v1/admin/workers/documents/{docId}/verify:
 *   post:
 *     summary: Verify Worker Document
 *     description: Marks worker KYC document VERIFIED with atomic audit log (self-verification prohibited).
 *     tags:
 *       - Admin Workers
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: docId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Document verified successfully
 *       403:
 *         description: Self-verification prohibited
 */
router.post('/documents/:docId/verify', workerAdminController.verifyDocument);

/**
 * @openapi
 * /api/v1/admin/workers/documents/{docId}/reject:
 *   post:
 *     summary: Reject Worker Document
 *     description: Rejects worker document with mandatory reason and atomic audit log.
 *     tags:
 *       - Admin Workers
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: docId
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - reason
 *             properties:
 *               reason:
 *                 type: string
 *     responses:
 *       200:
 *         description: Document rejected successfully
 */
router.post(
  '/documents/:docId/reject',
  validateRequest({ body: adminRejectDocumentSchema }),
  workerAdminController.rejectDocument
);

/**
 * @openapi
 * /api/v1/admin/workers/documents/{docId}/file:
 *   get:
 *     summary: Stream Worker Document File for Admin Inspection
 *     description: Streams document binary from private storage for authorized admin review.
 *     tags:
 *       - Admin Workers
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: docId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Document file binary stream
 */
router.get('/documents/:docId/file', workerAdminController.getDocumentFile);

/**
 * @openapi
 * /api/v1/admin/workers/skills/{skillId}/verify:
 *   post:
 *     summary: Verify Worker Trade Skill
 *     description: Marks worker trade skill VERIFIED with atomic audit log.
 *     tags:
 *       - Admin Workers
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: skillId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Skill verified successfully
 */
router.post('/skills/:skillId/verify', workerAdminController.verifySkill);

/**
 * @openapi
 * /api/v1/admin/workers/skills/{skillId}/reject:
 *   post:
 *     summary: Reject Worker Trade Skill
 *     description: Rejects worker trade skill with mandatory reason and atomic audit log.
 *     tags:
 *       - Admin Workers
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: skillId
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - reason
 *             properties:
 *               reason:
 *                 type: string
 *     responses:
 *       200:
 *         description: Skill rejected successfully
 */
router.post(
  '/skills/:skillId/reject',
  validateRequest({ body: adminRejectSkillSchema }),
  workerAdminController.rejectSkill
);

/**
 * @openapi
 * /api/v1/admin/workers/{id}/approve:
 *   post:
 *     summary: Approve Worker Application
 *     description: Enforces fail-closed KYC policy validation, marks worker APPROVED, provisions offline availability, and writes immutable audit log.
 *     tags:
 *       - Admin Workers
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Worker approved successfully
 *       400:
 *         description: KYC policy blocked or application in DRAFT
 *       403:
 *         description: Self-approval prohibited
 */
router.post(
  '/:id/approve',
  validateRequest({ body: adminApproveWorkerSchema }),
  workerAdminController.approveWorker
);

/**
 * @openapi
 * /api/v1/admin/workers/{id}/reject:
 *   post:
 *     summary: Reject Worker Application
 *     description: Rejects worker application with mandatory reason and immutable audit log.
 *     tags:
 *       - Admin Workers
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - reason
 *             properties:
 *               reason:
 *                 type: string
 *     responses:
 *       200:
 *         description: Worker rejected successfully
 */
router.post(
  '/:id/reject',
  validateRequest({ body: adminRejectWorkerSchema }),
  workerAdminController.rejectWorker
);

/**
 * @openapi
 * /api/v1/admin/workers/{id}/suspend:
 *   post:
 *     summary: Suspend Worker Profile
 *     description: Suspends approved worker with mandatory reason, forces availability offline, and preserves affiliations.
 *     tags:
 *       - Admin Workers
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - reason
 *             properties:
 *               reason:
 *                 type: string
 *     responses:
 *       200:
 *         description: Worker suspended successfully
 */
router.post(
  '/:id/suspend',
  validateRequest({ body: adminSuspendWorkerSchema }),
  workerAdminController.suspendWorker
);

/**
 * @openapi
 * /api/v1/admin/workers/{id}/reactivate:
 *   post:
 *     summary: Reactivate Suspended Worker Profile
 *     description: Validates active user account and restores approval status while keeping worker offline.
 *     tags:
 *       - Admin Workers
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Worker reactivated successfully
 */
router.post('/:id/reactivate', workerAdminController.reactivateWorker);

export const workerAdminRoutes = router;
