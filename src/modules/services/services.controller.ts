import { Request, Response, NextFunction } from 'express';
import { catalogPricingService, CatalogPricingService } from './services.service';
import { ApiResponse } from '../../common/utils/api-response.util';
import { prisma } from '../../config/db.config';

export class ServicesController {
  constructor(private service: CatalogPricingService = catalogPricingService) {}

  public listCategories = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.service.listCategories();
      ApiResponse.success(res, data, 'Service categories retrieved successfully');
    } catch (err) {
      next(err);
    }
  };

  public createCategory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.service.createCategory(req.body);
      ApiResponse.created(res, data, 'Service category created successfully');
    } catch (err) {
      next(err);
    }
  };

  public listServices = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.service.listServices({
        categoryId: req.query.categoryId as string | undefined,
        cityId: req.query.cityId as string | undefined,
      });
      ApiResponse.success(res, data, 'Services retrieved successfully');
    } catch (err) {
      next(err);
    }
  };

  public createService = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.service.createService(req.body);
      ApiResponse.created(res, data, 'Service created successfully');
    } catch (err) {
      next(err);
    }
  };

  public upsertRateCard = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.service.upsertRateCard(req.params.id, req.body);
      ApiResponse.success(res, data, 'Service rate card saved successfully');
    } catch (err) {
      next(err);
    }
  };

  public listPricingRules = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.service.listPricingRules(
        req.query.cityId as string | undefined,
        req.query.serviceCategoryId as string | undefined
      );
      ApiResponse.success(res, data, 'Pricing rules retrieved successfully');
    } catch (err) {
      next(err);
    }
  };

  public createPricingRule = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.service.createPricingRule(req.body);
      ApiResponse.created(res, data, 'Pricing rule created successfully');
    } catch (err) {
      next(err);
    }
  };

  public createCoupon = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.service.createCoupon(req.body);
      ApiResponse.created(res, data, 'Coupon created successfully');
    } catch (err) {
      next(err);
    }
  };

  public validateCoupon = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      let customerId: bigint | undefined;
      if (req.user?.userId) {
        const cust = await prisma.customerProfile.findUnique({
          where: { userId: BigInt(req.user.userId) },
          select: { id: true },
        });
        customerId = cust?.id;
      }

      const result = await this.service.validateAndComputeCoupon(
        req.body.couponCode,
        req.body.bookingAmount,
        customerId
      );
      ApiResponse.success(
        res,
        {
          ...result,
          couponId: result.couponId.toString(),
        },
        'Coupon is valid and discount computed'
      );
    } catch (err) {
      next(err);
    }
  };

  public estimateFare = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      let customerId: bigint | undefined;
      if (req.user?.userId) {
        const cust = await prisma.customerProfile.findUnique({
          where: { userId: BigInt(req.user.userId) },
          select: { id: true },
        });
        customerId = cust?.id;
      }

      const estimate = await this.service.estimateFare({
        ...req.body,
        customerId,
      });
      ApiResponse.success(res, estimate, 'Fare estimate calculated successfully');
    } catch (err) {
      next(err);
    }
  };
}

export const servicesController = new ServicesController();
