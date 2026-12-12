import { Request, Response, NextFunction } from 'express';
import { paymentsService, PaymentsService } from './payments.service';
import { ApiResponse } from '../../common/utils/api-response.util';

export class PaymentsController {
  constructor(private service: PaymentsService = paymentsService) {}

  public initiatePayment = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.service.initiatePayment(req.user!.userId, req.body);
      ApiResponse.created(res, data, 'Payment initiated successfully');
    } catch (err) {
      next(err);
    }
  };

  public capturePayment = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.service.capturePayment(
        req.user!.userId,
        req.user!.roles || [],
        req.params.id,
        req.body
      );
      ApiResponse.success(res, data, 'Payment captured successfully');
    } catch (err) {
      next(err);
    }
  };

  public getBookingPayments = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.service.getBookingPayments(
        req.user!.userId,
        req.user!.roles || [],
        req.params.bookingId
      );
      ApiResponse.success(res, data, 'Booking payments retrieved successfully');
    } catch (err) {
      next(err);
    }
  };

  public refundPayment = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.service.processRefund(req.user!.userId, req.params.id, req.body);
      ApiResponse.success(res, data, 'Refund processed successfully');
    } catch (err) {
      next(err);
    }
  };

  public getMyWallet = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.service.getMyWallet(req.user!.userId);
      ApiResponse.success(res, data, 'Partner wallet retrieved successfully');
    } catch (err) {
      next(err);
    }
  };

  public withdrawFromWallet = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.service.withdrawFromWallet(req.user!.userId, req.body);
      ApiResponse.success(res, data, 'Wallet withdrawal processed successfully');
    } catch (err) {
      next(err);
    }
  };
}

export const paymentsController = new PaymentsController();
