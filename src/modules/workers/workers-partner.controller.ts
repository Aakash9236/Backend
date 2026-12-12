import { Request, Response, NextFunction } from 'express';
import {
  workerInvitationService,
  WorkerInvitationService,
} from './services/worker-invitation.service';
import {
  workerAffiliationService,
  WorkerAffiliationService,
} from './services/worker-affiliation.service';
import { ApiResponse } from '../../common/utils/api-response.util';

export class WorkerPartnerController {
  constructor(
    private invitationService: WorkerInvitationService = workerInvitationService,
    private affiliationService: WorkerAffiliationService = workerAffiliationService
  ) {}

  // ==========================================================================
  // 1. Partner Worker Invitations
  // ==========================================================================

  public sendInvitation = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const partnerUserId = req.user!.userId;
      const result = await this.invitationService.createInvitation(partnerUserId, req.body);

      ApiResponse.created(
        res,
        {
          ...result.invitation,
          invitationToken: result.rawToken,
        },
        'Worker invitation sent successfully'
      );
    } catch (err) {
      next(err);
    }
  };

  public listInvitations = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const partnerUserId = req.user!.userId;
      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
      const status = req.query.status as string | undefined;

      const result = await this.invitationService.listPartnerInvitations(
        partnerUserId,
        { status },
        { page, limit }
      );

      ApiResponse.success(res, result.items, 'Partner worker invitations retrieved successfully', 200, {
        total: result.total,
        page: result.page,
        limit: result.limit,
        totalPages: result.totalPages,
      });
    } catch (err) {
      next(err);
    }
  };

  public getInvitation = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const partnerUserId = req.user!.userId;
      const invitationId = req.params.id;
      const result = await this.invitationService.getPartnerInvitationById(partnerUserId, invitationId);
      ApiResponse.success(res, result, 'Worker invitation details retrieved successfully');
    } catch (err) {
      next(err);
    }
  };

  public revokeInvitation = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const partnerUserId = req.user!.userId;
      const invitationId = req.params.id;
      const reason = req.body?.reason;

      const result = await this.invitationService.revokeInvitation(
        partnerUserId,
        invitationId,
        reason
      );
      ApiResponse.success(res, result, 'Worker invitation revoked successfully');
    } catch (err) {
      next(err);
    }
  };

  public resendInvitation = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const partnerUserId = req.user!.userId;
      const invitationId = req.params.id;

      const result = await this.invitationService.resendInvitation(partnerUserId, invitationId);
      ApiResponse.success(
        res,
        {
          ...result.invitation,
          invitationToken: result.rawToken,
        },
        'Worker invitation resent with rotated token successfully'
      );
    } catch (err) {
      next(err);
    }
  };

  // ==========================================================================
  // 2. Partner Affiliated Workers
  // ==========================================================================

  public listAffiliatedWorkers = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const partnerUserId = req.user!.userId;
      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
      const status = req.query.status as string | undefined;

      const result = await this.affiliationService.listPartnerWorkers(partnerUserId, {
        status,
        page,
        limit,
      });

      ApiResponse.success(res, result.items, 'Affiliated workers retrieved successfully', 200, {
        total: result.total,
        page: result.page,
        limit: result.limit,
        totalPages: result.totalPages,
      });
    } catch (err) {
      next(err);
    }
  };

  public getAffiliatedWorker = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const partnerUserId = req.user!.userId;
      const affiliationId = req.params.id;
      const result = await this.affiliationService.getPartnerWorkerDetails(
        partnerUserId,
        affiliationId
      );
      ApiResponse.success(res, result, 'Affiliated worker details retrieved successfully');
    } catch (err) {
      next(err);
    }
  };

  public terminateAffiliation = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const partnerUserId = req.user!.userId;
      const affiliationId = req.params.id;
      const { reason } = req.body;

      const result = await this.affiliationService.terminatePartnerAffiliation(
        partnerUserId,
        affiliationId,
        reason
      );
      ApiResponse.success(res, result, 'Worker affiliation terminated successfully');
    } catch (err) {
      next(err);
    }
  };
}

export const workerPartnerController = new WorkerPartnerController();
