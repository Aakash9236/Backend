import { Router } from 'express';
import { shiftingController } from './shifting.controller';
import { requireAuth, requireAdmin, validateRequest } from '../../common/middlewares';
import {
  createInventoryCategorySchema,
  createInventoryItemSchema,
  createVehicleTypeSchema,
} from './shifting.validator';

const router = Router();

/**
 * @openapi
 * /api/v1/shifting/inventory:
 *   get:
 *     summary: List Shifting Inventory Categories and Items
 *     tags:
 *       - Shifting
 *     responses:
 *       200:
 *         description: Inventory catalog retrieved
 */
router.get('/inventory', shiftingController.listInventory);

router.post(
  '/inventory-categories',
  requireAuth,
  requireAdmin,
  validateRequest({ body: createInventoryCategorySchema }),
  shiftingController.createInventoryCategory
);

router.post(
  '/inventory-items',
  requireAuth,
  requireAdmin,
  validateRequest({ body: createInventoryItemSchema }),
  shiftingController.createInventoryItem
);

/**
 * @openapi
 * /api/v1/shifting/vehicle-types:
 *   get:
 *     summary: List Active Shifting Vehicle Types
 *     tags:
 *       - Shifting
 *     responses:
 *       200:
 *         description: Vehicle types retrieved
 */
router.get('/vehicle-types', shiftingController.listVehicleTypes);

router.post(
  '/vehicle-types',
  requireAuth,
  requireAdmin,
  validateRequest({ body: createVehicleTypeSchema }),
  shiftingController.createVehicleType
);

export const shiftingRoutes = router;
