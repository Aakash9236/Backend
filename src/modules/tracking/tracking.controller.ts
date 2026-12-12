import { Request, Response, NextFunction } from 'express';
import { trackingService, TrackingService } from './tracking.service';
import { ApiResponse } from '../../common/utils/api-response.util';

export class TrackingController {
  constructor(private service: TrackingService = trackingService) {}

  public updateAvailability = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.service.updatePartnerAvailability(
        req.user!.userId,
        req.body.isOnline
      );
      ApiResponse.success(res, data, 'Partner availability updated successfully');
    } catch (err) {
      next(err);
    }
  };

  public updateLocation = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.service.updatePartnerLocation(req.user!.userId, req.body);
      ApiResponse.success(res, data, 'Partner live location updated successfully');
    } catch (err) {
      next(err);
    }
  };

  public getBookingLiveTracking = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.service.getLiveTrackingForBooking(
        req.user!.userId,
        req.user!.roles || [],
        req.params.bookingId
      );
      ApiResponse.success(res, data, 'Live booking tracking retrieved successfully');
    } catch (err) {
      next(err);
    }
  };

  public findNearby = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const lat = Number(req.query.latitude);
      const lng = Number(req.query.longitude);
      const radiusKm = req.query.radiusKm ? Number(req.query.radiusKm) : 10;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
      const data = await this.service.findNearbyPartners(lat, lng, radiusKm, limit);
      ApiResponse.success(res, data, 'Nearby available partners retrieved successfully');
    } catch (err) {
      next(err);
    }
  };
}

export const trackingController = new TrackingController();
