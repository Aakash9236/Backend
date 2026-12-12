import { Router } from 'express';
import { workerPartnerController } from './workers-partner.controller';
import {
  requireAuth,
  requireActiveRole,
  validateRequest,
} from '../../common/middlewares';
import { UserRole } from '../../common/constants';
import {
  createWorkerInvitationSchema,
  revokeWorkerInvitationSchema,
  terminateAffiliationSchema,
  workerInvitationFilterQuerySchema,
} from './workers.validator';

const router = Router();

// All partner worker management endpoints require authentication and active PARTNER role context
router.use(requireAuth, requireActiveRole(UserRole.PARTNER));

// ============================================================================
// Partner Worker Invitations
// ============================================================================

/**
 * @openapi
 * /api/v1/partners/workers/invitations:
 *   post:
 *     summary: Invite Worker to Partner Network
 *     description: Sends a non-exclusive partnership invitation to a worker's normalized mobile number (7-day IST expiry).
 *     tags:
 *       - Partner Workers
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - invitedMobile
 *             properties:
 *               invitedMobile:
 *                 type: string
 *                 example: "+919876543210"
 *               workerName:
 *                 type: string
 *               proposedRole:
 *                 type: string
 *               notes:
 *                 type: string
 *     responses:
 *       201:
 *         description: Worker invitation created and delivered
 *       409:
 *         description: Pending invitation or active affiliation already exists
 */
router.post(
  '/invitations',
  validateRequest({ body: createWorkerInvitationSchema }),
  workerPartnerController.sendInvitation
);

/**
 * @openapi
 * /api/v1/partners/workers/invitations:
 *   get:
 *     summary: List Sent Worker Invitations
 *     description: Lists all worker invitations sent by the authenticated partner with optional status filtering.
 *     tags:
 *       - Partner Workers
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [PENDING, ACCEPTED, REJECTED, EXPIRED, REVOKED]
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
 *         description: Partner invitations retrieved successfully
 */
router.get(
  '/invitations',
  validateRequest({ query: workerInvitationFilterQuerySchema }),
  workerPartnerController.listInvitations
);

/**
 * @openapi
 * /api/v1/partners/workers/invitations/{id}:
 *   get:
 *     summary: Get Partner Worker Invitation Details
 *     description: Retrieves details of a specific invitation owned by the partner.
 *     tags:
 *       - Partner Workers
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
 *         description: Invitation details retrieved successfully
 *       403:
 *         description: Forbidden (cross-partner isolation)
 */
router.get('/invitations/:id', workerPartnerController.getInvitation);

/**
 * @openapi
 * /api/v1/partners/workers/invitations/{id}/revoke:
 *   post:
 *     summary: Revoke Pending Worker Invitation
 *     description: Revokes a pending worker invitation before acceptance.
 *     tags:
 *       - Partner Workers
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
 *         description: Invitation revoked successfully
 */
router.post(
  '/invitations/:id/revoke',
  validateRequest({ body: revokeWorkerInvitationSchema }),
  workerPartnerController.revokeInvitation
);

/**
 * @openapi
 * /api/v1/partners/workers/invitations/{id}/resend:
 *   post:
 *     summary: Resend Pending Worker Invitation
 *     description: Rotates the cryptographic invitation token and refreshes the 7-day IST expiry window.
 *     tags:
 *       - Partner Workers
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
 *         description: Invitation resent with rotated token
 */
router.post('/invitations/:id/resend', workerPartnerController.resendInvitation);

// ============================================================================
// Partner Worker Affiliations
// ============================================================================

/**
 * @openapi
 * /api/v1/partners/workers/affiliations:
 *   get:
 *     summary: List Affiliated Workers
 *     description: Lists workers affiliated with the authenticated partner's organization (excludes private KYC documents).
 *     tags:
 *       - Partner Workers
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [ACTIVE, TERMINATED]
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Affiliated workers retrieved successfully
 */
router.get('/affiliations', workerPartnerController.listAffiliatedWorkers);

/**
 * @openapi
 * /api/v1/partners/workers/affiliations/{id}:
 *   get:
 *     summary: Get Affiliated Worker Details
 *     description: Retrieves non-sensitive affiliation details for a worker affiliated with the partner.
 *     tags:
 *       - Partner Workers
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
 *         description: Affiliated worker details retrieved successfully
 *       403:
 *         description: Forbidden (cross-partner isolation)
 */
router.get('/affiliations/:id', workerPartnerController.getAffiliatedWorker);

/**
 * @openapi
 * /api/v1/partners/workers/affiliations/{id}/terminate:
 *   post:
 *     summary: Terminate Worker Affiliation by Partner
 *     description: Terminates an active worker-partner affiliation with mandatory reason and preserves audit history.
 *     tags:
 *       - Partner Workers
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
 *         description: Worker affiliation terminated successfully
 */
router.post(
  '/affiliations/:id/terminate',
  validateRequest({ body: terminateAffiliationSchema }),
  workerPartnerController.terminateAffiliation
);

export const workerPartnerRoutes = router;
