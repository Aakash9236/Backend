import { Router } from 'express';
import { trackingController } from './tracking.controller';
import { requireAuth, requireActiveRole, validateRequest } from '../../common/middlewares';
import { UserRole } from '../../common/constants';
import {
  toggleAvailabilitySchema,
  updateLocationSchema,
  nearbyQuerySchema,
} from './tracking.validator';

const router = Router();

router.use(requireAuth);

/**
 * @openapi
 * /api/v1/tracking/availability:
 *   post:
 *     tags: [Tracking & Availability]
 *     summary: Toggle partner online availability and store location
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [isOnline]
 *             properties:
 *               isOnline:
 *                 type: boolean
 *               lat:
 *                 type: number
 *               lng:
 *                 type: number
 *     responses:
 *       200:
 *         description: Availability updated
 */
router.post(
  '/availability',
  requireActiveRole(UserRole.PARTNER),
  validateRequest({ body: toggleAvailabilitySchema }),
  trackingController.updateAvailability
);

/**
 * @openapi
 * /api/v1/tracking/location:
 *   post:
 *     tags: [Tracking & Availability]
 *     summary: Stream live GPS coordinates for active partner
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [lat, lng]
 *             properties:
 *               lat:
 *                 type: number
 *               lng:
 *                 type: number
 *     responses:
 *       200:
 *         description: Location updated
 */
router.post(
  '/location',
  requireActiveRole(UserRole.PARTNER),
  validateRequest({ body: updateLocationSchema }),
  trackingController.updateLocation
);

/**
 * @openapi
 * /api/v1/tracking/bookings/{bookingId}/live:
 *   get:
 *     tags: [Tracking & Availability]
 *     summary: Get live tracking telemetry for an active booking (partner or direct worker)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: bookingId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Live tracking snapshot
 */
router.get(
  '/bookings/:bookingId/live',
  trackingController.getBookingLiveTracking
);

/**
 * @openapi
 * /api/v1/tracking/nearby:
 *   get:
 *     tags: [Tracking & Availability]
 *     summary: Find nearby available partners within radius
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: lat
 *         required: true
 *         schema:
 *           type: number
 *       - in: query
 *         name: lng
 *         required: true
 *         schema:
 *           type: number
 *       - in: query
 *         name: radiusKm
 *         schema:
 *           type: number
 *     responses:
 *       200:
 *         description: Nearby partners list
 */
router.get(
  '/nearby',
  validateRequest({ query: nearbyQuerySchema }),
  trackingController.findNearby
);

export const trackingRoutes = router;
