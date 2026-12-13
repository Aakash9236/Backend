import { Request, Response, NextFunction } from 'express';
import { bookingService, BookingService } from './bookings.service';
import { dispatchService, DispatchService } from './dispatch.service';
import { ApiResponse } from '../../common/utils/api-response.util';

export class BookingsController {
  constructor(
    private bService: BookingService = bookingService,
    private dService: DispatchService = dispatchService
  ) {}

  public createHomeServiceBooking = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.bService.createHomeServiceBooking(req.user!.userId, req.body);
      ApiResponse.created(res, data, 'Home service booking created successfully');
    } catch (err) {
      next(err);
    }
  };

  public createShiftingBooking = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.bService.createShiftingBooking(req.user!.userId, req.body);
      ApiResponse.created(res, data, 'Shifting booking created successfully');
    } catch (err) {
      next(err);
    }
  };

  public createVehicleRentalBooking = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.bService.createVehicleRentalBooking(req.user!.userId, req.body);
      ApiResponse.created(res, data, 'Vehicle rental booking created successfully');
    } catch (err) {
      next(err);
    }
  };

  public listBookings = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
      const status = req.query.status as string | undefined;
      const bookingType = req.query.bookingType as string | undefined;
      const result = await this.bService.listBookings(
        req.user!.userId,
        req.user!.activeRole,
        page,
        limit,
        status,
        bookingType
      );
      ApiResponse.success(res, result.items, 'Bookings retrieved successfully', 200, {
        total: result.total,
        page: result.page,
        limit: result.limit,
        totalPages: result.totalPages,
      });
    } catch (err) {
      next(err);
    }
  };

  public getBookingById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.bService.getBookingById(
        req.user!.userId,
        req.user!.roles || [],
        req.params.id
      );
      ApiResponse.success(res, data, 'Booking details retrieved successfully');
    } catch (err) {
      next(err);
    }
  };

  public cancelBooking = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.bService.cancelBooking(
        req.user!.userId,
        req.user!.roles || [],
        req.params.id,
        req.body.reason
      );
      ApiResponse.success(res, data, 'Booking cancelled successfully');
    } catch (err) {
      next(err);
    }
  };

  public transitionStatus = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.bService.transitionBookingStatus(
        req.user!.userId,
        req.user!.roles || [],
        req.params.id,
        req.body.status,
        req.body.comment
      );
      ApiResponse.success(res, data, `Booking status transitioned to ${req.body.status}`);
    } catch (err) {
      next(err);
    }
  };

  public dispatchBooking = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.dService.dispatchBooking(
        req.user!.userId,
        req.params.id,
        req.body
      );
      ApiResponse.success(res, data, 'Booking dispatched to matching partners successfully');
    } catch (err) {
      next(err);
    }
  };

  public listPartnerOffers = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.dService.listPartnerOffers(req.user!.userId);
      ApiResponse.success(res, data, 'Partner dispatch offers retrieved successfully');
    } catch (err) {
      next(err);
    }
  };

  public acceptOffer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.dService.acceptOffer(req.user!.userId, req.params.assignmentId);
      ApiResponse.success(res, data, 'Booking offer accepted successfully');
    } catch (err) {
      next(err);
    }
  };

  public rejectOffer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.dService.rejectOffer(
        req.user!.userId,
        req.params.assignmentId,
        req.body?.reason
      );
      ApiResponse.success(res, data, 'Booking offer declined successfully');
    } catch (err) {
      next(err);
    }
  };

  public listWorkerOffers = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.dService.listWorkerOffers(req.user!.userId);
      ApiResponse.success(res, data, 'Worker dispatch offers retrieved successfully');
    } catch (err) {
      next(err);
    }
  };

  public acceptWorkerOffer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.dService.acceptWorkerOffer(req.user!.userId, req.params.assignmentId);
      ApiResponse.success(res, data, 'Worker booking offer accepted successfully');
    } catch (err) {
      next(err);
    }
  };

  public rejectWorkerOffer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.dService.rejectWorkerOffer(
        req.user!.userId,
        req.params.assignmentId,
        req.body?.reason
      );
      ApiResponse.success(res, data, 'Worker booking offer declined successfully');
    } catch (err) {
      next(err);
    }
  };
}

export const bookingsController = new BookingsController();
