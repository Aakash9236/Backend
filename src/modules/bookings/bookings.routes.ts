import { Router } from 'express';
import { bookingsController } from './bookings.controller';
import {
  requireAuth,
  requireAdmin,
  requireActiveRole,
  validateRequest,
} from '../../common/middlewares';
import { UserRole } from '../../common/constants';
import {
  createHomeServiceBookingSchema,
  createShiftingBookingSchema,
  createVehicleRentalBookingSchema,
  cancelBookingSchema,
  transitionBookingStatusSchema,
  dispatchBookingSchema,
  rejectOfferSchema,
} from './bookings.validator';

const router = Router();

router.use(requireAuth);

// Partner Dispatch Offer Endpoints (placed above /:id to prevent route param collision)
/**
 * @openapi
 * /api/v1/bookings/dispatch/offers:
 *   get:
 *     tags: [Bookings & Dispatch]
 *     summary: List pending partner dispatch offers
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Pending dispatch offers for the active partner
 */
router.get(
  '/dispatch/offers',
  requireActiveRole(UserRole.PARTNER),
  bookingsController.listPartnerOffers
);

/**
 * @openapi
 * /api/v1/bookings/dispatch/offers/{assignmentId}/accept:
 *   post:
 *     tags: [Bookings & Dispatch]
 *     summary: Accept a partner dispatch offer
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: assignmentId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Offer accepted and booking confirmed
 */
router.post(
  '/dispatch/offers/:assignmentId/accept',
  requireActiveRole(UserRole.PARTNER),
  bookingsController.acceptOffer
);

/**
 * @openapi
 * /api/v1/bookings/dispatch/offers/{assignmentId}/reject:
 *   post:
 *     tags: [Bookings & Dispatch]
 *     summary: Reject a partner dispatch offer
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: assignmentId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               reason:
 *                 type: string
 *     responses:
 *       200:
 *         description: Offer rejected
 */
router.post(
  '/dispatch/offers/:assignmentId/reject',
  requireActiveRole(UserRole.PARTNER),
  validateRequest({ body: rejectOfferSchema }),
  bookingsController.rejectOffer
);

// Worker Direct Dispatch Offer Endpoints (placed above /:id to prevent route param collision)
/**
 * @openapi
 * /api/v1/bookings/dispatch/worker-offers:
 *   get:
 *     tags: [Bookings & Dispatch]
 *     summary: List pending direct dispatch offers for the active worker
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Pending dispatch offers for the authenticated worker
 */
router.get(
  '/dispatch/worker-offers',
  requireActiveRole(UserRole.WORKER),
  bookingsController.listWorkerOffers
);

/**
 * @openapi
 * /api/v1/bookings/dispatch/worker-offers/{assignmentId}/accept:
 *   post:
 *     tags: [Bookings & Dispatch]
 *     summary: Accept a direct worker dispatch offer
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: assignmentId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Offer accepted and booking confirmed for the worker
 */
router.post(
  '/dispatch/worker-offers/:assignmentId/accept',
  requireActiveRole(UserRole.WORKER),
  bookingsController.acceptWorkerOffer
);

/**
 * @openapi
 * /api/v1/bookings/dispatch/worker-offers/{assignmentId}/reject:
 *   post:
 *     tags: [Bookings & Dispatch]
 *     summary: Reject a direct worker dispatch offer
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: assignmentId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               reason:
 *                 type: string
 *     responses:
 *       200:
 *         description: Worker offer rejected
 */
router.post(
  '/dispatch/worker-offers/:assignmentId/reject',
  requireActiveRole(UserRole.WORKER),
  validateRequest({ body: rejectOfferSchema }),
  bookingsController.rejectWorkerOffer
);

// Booking Creation Endpoints
/**
 * @openapi
 * /api/v1/bookings/home-services:
 *   post:
 *     tags: [Bookings & Dispatch]
 *     summary: Create a home services booking
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       201:
 *         description: Home service booking created
 */
router.post(
  '/home-services',
  validateRequest({ body: createHomeServiceBookingSchema }),
  bookingsController.createHomeServiceBooking
);

/**
 * @openapi
 * /api/v1/bookings/shifting:
 *   post:
 *     tags: [Bookings & Dispatch]
 *     summary: Create a shifting/relocation booking
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       201:
 *         description: Shifting booking created
 */
router.post(
  '/shifting',
  validateRequest({ body: createShiftingBookingSchema }),
  bookingsController.createShiftingBooking
);

/**
 * @openapi
 * /api/v1/bookings/vehicle-rental:
 *   post:
 *     tags: [Bookings & Dispatch]
 *     summary: Create a vehicle rental booking
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       201:
 *         description: Vehicle rental booking created
 */
router.post(
  '/vehicle-rental',
  validateRequest({ body: createVehicleRentalBookingSchema }),
  bookingsController.createVehicleRentalBooking
);

// Booking Inspection & Lifecycle Mutations
/**
 * @openapi
 * /api/v1/bookings:
 *   get:
 *     tags: [Bookings & Dispatch]
 *     summary: List bookings scoped by active user role (Customer, Partner, Worker, or Admin)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *       - in: query
 *         name: bookingType
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Paginated list of bookings
 */
router.get('/', bookingsController.listBookings);

/**
 * @openapi
 * /api/v1/bookings/{id}:
 *   get:
 *     tags: [Bookings & Dispatch]
 *     summary: Get full details of a booking by ID
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Booking details
 */
router.get('/:id', bookingsController.getBookingById);

/**
 * @openapi
 * /api/v1/bookings/{id}/cancel:
 *   patch:
 *     tags: [Bookings & Dispatch]
 *     summary: Cancel a booking
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Booking cancelled
 *   post:
 *     tags: [Bookings & Dispatch]
 *     summary: Cancel a booking (POST alias)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Booking cancelled
 */
router.patch(
  '/:id/cancel',
  validateRequest({ body: cancelBookingSchema }),
  bookingsController.cancelBooking
);
router.post(
  '/:id/cancel',
  validateRequest({ body: cancelBookingSchema }),
  bookingsController.cancelBooking
);

/**
 * @openapi
 * /api/v1/bookings/{id}/status:
 *   patch:
 *     tags: [Bookings & Dispatch]
 *     summary: Transition booking lifecycle status
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [status]
 *             properties:
 *               status:
 *                 type: string
 *                 enum: [PROVIDER_EN_ROUTE, IN_PROGRESS, COMPLETED, FAILED]
 *     responses:
 *       200:
 *         description: Booking status updated
 */
router.patch(
  '/:id/status',
  validateRequest({ body: transitionBookingStatusSchema }),
  bookingsController.transitionStatus
);

/**
 * @openapi
 * /api/v1/bookings/{id}/dispatch:
 *   post:
 *     tags: [Bookings & Dispatch]
 *     summary: Dispatch booking offers to eligible partners and/or independent workers
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               maxOffers:
 *                 type: integer
 *               targetPartnerIds:
 *                 type: array
 *                 items:
 *                   type: string
 *                   format: uuid
 *               includeWorkers:
 *                 type: boolean
 *               targetWorkerIds:
 *                 type: array
 *                 items:
 *                   type: string
 *                   format: uuid
 *     responses:
 *       200:
 *         description: Dispatch offers sent
 */
router.post(
  '/:id/dispatch',
  requireAdmin,
  validateRequest({ body: dispatchBookingSchema }),
  bookingsController.dispatchBooking
);

export const bookingRoutes = router;
