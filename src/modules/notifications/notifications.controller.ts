import { Request, Response, NextFunction } from 'express';
import {
  notificationService,
  reviewService,
  NotificationService,
  ReviewService,
} from './notifications.service';
import { ApiResponse } from '../../common/utils/api-response.util';

export class NotificationsController {
  constructor(
    private notifService: NotificationService = notificationService,
    private revService: ReviewService = reviewService
  ) {}

  public listMyNotifications = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
      const result = await this.notifService.listMyNotifications(req.user!.userId, page, limit);
      ApiResponse.success(res, result.items, 'Notifications retrieved successfully', 200, {
        unreadCount: result.unreadCount,
        total: result.total,
        page: result.page,
        limit: result.limit,
        totalPages: result.totalPages,
      });
    } catch (err) {
      next(err);
    }
  };

  public markRead = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.notifService.markRead(req.user!.userId, req.params.id);
      ApiResponse.success(res, data, 'Notification marked as read');
    } catch (err) {
      next(err);
    }
  };

  public markAllRead = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.notifService.markAllRead(req.user!.userId);
      ApiResponse.success(res, data, 'All notifications marked as read');
    } catch (err) {
      next(err);
    }
  };

  public submitReview = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.revService.submitReview(req.user!.userId, req.body);
      ApiResponse.created(res, data, 'Review submitted successfully');
    } catch (err) {
      next(err);
    }
  };

  public getUserRatings = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.revService.getUserRatings(req.params.userId);
      ApiResponse.success(res, data, 'User ratings retrieved successfully');
    } catch (err) {
      next(err);
    }
  };

  public getBookingReviews = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.revService.getBookingReviews(req.params.bookingId);
      ApiResponse.success(res, data, 'Booking reviews retrieved successfully');
    } catch (err) {
      next(err);
    }
  };
}

export const notificationsController = new NotificationsController();
