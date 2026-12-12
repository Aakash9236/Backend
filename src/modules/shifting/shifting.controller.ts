import { Request, Response, NextFunction } from 'express';
import { shiftingCatalogService, ShiftingCatalogService } from './shifting.service';
import { ApiResponse } from '../../common/utils/api-response.util';

export class ShiftingController {
  constructor(private service: ShiftingCatalogService = shiftingCatalogService) {}

  public listInventory = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.service.listInventoryCatalog();
      ApiResponse.success(res, data, 'Shifting inventory catalog retrieved successfully');
    } catch (err) {
      next(err);
    }
  };

  public createInventoryCategory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.service.createInventoryCategory(req.body);
      ApiResponse.created(res, data, 'Inventory category created successfully');
    } catch (err) {
      next(err);
    }
  };

  public createInventoryItem = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.service.createInventoryItem(req.body);
      ApiResponse.created(res, data, 'Inventory item created successfully');
    } catch (err) {
      next(err);
    }
  };

  public listVehicleTypes = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.service.listVehicleTypes();
      ApiResponse.success(res, data, 'Vehicle types retrieved successfully');
    } catch (err) {
      next(err);
    }
  };

  public createVehicleType = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.service.createVehicleType(req.body);
      ApiResponse.created(res, data, 'Vehicle type created successfully');
    } catch (err) {
      next(err);
    }
  };
}

export const shiftingController = new ShiftingController();
