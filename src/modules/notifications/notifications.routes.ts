import { Router } from 'express';
import { notificationsController } from './notifications.controller';
import { requireAuth, validateRequest } from '../../common/middlewares';
import { createReviewSchema, paginationQuerySchema } from './notifications.validator';

const router = Router();

// Public review read endpoints
/**
 * @openapi
 * /api/v1/reviews/users/{userId}:
 *   get:
 *     tags: [Notifications & Reviews]
 *     summary: Get public ratings summary and reviews for a provider user
 *     parameters:
 *       - in: path
 *         name: userId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Rating summary and review list
 */
router.get('/reviews/users/:userId', notificationsController.getUserRatings);

/**
 * @openapi
 * /api/v1/reviews/bookings/{bookingId}:
 *   get:
 *     tags: [Notifications & Reviews]
 *     summary: Get reviews associated with a booking
 *     parameters:
 *       - in: path
 *         name: bookingId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Booking reviews
 */
router.get('/reviews/bookings/:bookingId', notificationsController.getBookingReviews);

// Authenticated notification & review write endpoints
router.use(requireAuth);

/**
 * @openapi
 * /api/v1/notifications:
 *   get:
 *     tags: [Notifications & Reviews]
 *     summary: List authenticated user notifications
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Paginated notification inbox
 */
router.get(
  '/',
  validateRequest({ query: paginationQuerySchema }),
  notificationsController.listMyNotifications
);

/**
 * @openapi
 * /api/v1/notifications/read-all:
 *   patch:
 *     tags: [Notifications & Reviews]
 *     summary: Mark all notifications as read
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: All notifications marked as read
 */
router.patch('/read-all', notificationsController.markAllRead);

/**
 * @openapi
 * /api/v1/notifications/{id}/read:
 *   patch:
 *     tags: [Notifications & Reviews]
 *     summary: Mark a single notification as read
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
 *         description: Notification marked as read
 */
router.patch('/:id/read', notificationsController.markRead);

/**
 * @openapi
 * /api/v1/reviews:
 *   post:
 *     tags: [Notifications & Reviews]
 *     summary: Submit a customer rating & review for a completed booking
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       201:
 *         description: Review submitted
 */
router.post(
  '/reviews',
  validateRequest({ body: createReviewSchema }),
  notificationsController.submitReview
);

export const notificationRoutes = router;
