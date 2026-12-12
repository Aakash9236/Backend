import { Request, Response, NextFunction } from 'express';
import {
  workerAdminGovernanceService,
  WorkerAdminGovernanceService,
  AdminClientInfo,
} from './services/worker-admin-governance.service';
import { ApiResponse } from '../../common/utils/api-response.util';

export class WorkerAdminController {
  constructor(
    private adminService: WorkerAdminGovernanceService = workerAdminGovernanceService
  ) {}

  private extractClientInfo(req: Request): AdminClientInfo {
    return {
      ip: req.ip || req.socket.remoteAddress,
      userAgent: req.headers['user-agent'],
    };
  }

  // ==========================================================================
  // 1. Worker Applications Queue & Dossier
  // ==========================================================================

  public listApplications = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const adminUserId = req.user!.userId;
      const callerRole = req.user!.activeRole;

      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;

      const filter = {
        approvalStatus: req.query.approvalStatus as string | undefined,
        submissionStatus: req.query.submissionStatus as string | undefined,
        workerType: req.query.workerType as string | undefined,
        primaryCityId: req.query.primaryCityId as string | undefined,
        search: req.query.search as string | undefined,
        isActive:
          req.query.isActive !== undefined
            ? req.query.isActive === 'true' || (req.query.isActive as any) === true
            : undefined,
      };

      const result = await this.adminService.listWorkerApplications(
        adminUserId,
        filter,
        { page, limit },
        callerRole
      );

      ApiResponse.success(res, result.items, 'Worker applications retrieved successfully', 200, {
        total: result.total,
        page: result.page,
        limit: result.limit,
        totalPages: result.totalPages,
      });
    } catch (err) {
      next(err);
    }
  };

  public getPendingWorkers = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const adminUserId = req.user!.userId;
      const callerRole = req.user!.activeRole;

      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;

      const result = await this.adminService.listWorkerApplications(
        adminUserId,
        {
          approvalStatus: 'PENDING',
          workerType: req.query.workerType as string | undefined,
          primaryCityId: req.query.primaryCityId as string | undefined,
          search: req.query.search as string | undefined,
        },
        { page, limit },
        callerRole
      );

      ApiResponse.success(res, result.items, 'Pending worker applications retrieved successfully', 200, {
        total: result.total,
        page: result.page,
        limit: result.limit,
        totalPages: result.totalPages,
      });
    } catch (err) {
      next(err);
    }
  };

  public getWorkerDossier = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const adminUserId = req.user!.userId;
      const callerRole = req.user!.activeRole;
      const workerId = req.params.id;

      const dossier = await this.adminService.getWorkerApplicationDetails(
        adminUserId,
        workerId,
        callerRole
      );
      ApiResponse.success(res, dossier, 'Worker verification dossier retrieved successfully');
    } catch (err) {
      next(err);
    }
  };

  // ==========================================================================
  // 2. Document & Skill Verification
  // ==========================================================================

  public verifyDocument = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const adminUserId = req.user!.userId;
      const callerRole = req.user!.activeRole;
      const docId = req.params.docId;
      const clientInfo = this.extractClientInfo(req);

      const result = await this.adminService.verifyWorkerDocument(
        adminUserId,
        docId,
        clientInfo,
        callerRole
      );
      ApiResponse.success(res, result, 'Worker document verified successfully');
    } catch (err) {
      next(err);
    }
  };

  public rejectDocument = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const adminUserId = req.user!.userId;
      const callerRole = req.user!.activeRole;
      const docId = req.params.docId;
      const { reason } = req.body;
      const clientInfo = this.extractClientInfo(req);

      const result = await this.adminService.rejectWorkerDocument(
        adminUserId,
        docId,
        reason,
        clientInfo,
        callerRole
      );
      ApiResponse.success(res, result, 'Worker document rejected successfully');
    } catch (err) {
      next(err);
    }
  };

  public getDocumentFile = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const adminUserId = req.user!.userId;
      const callerRole = req.user!.activeRole;
      const docId = req.params.docId;

      const { buffer, mimeType } = await this.adminService.getDocumentFileForAdmin(
        adminUserId,
        docId,
        callerRole
      );

      res.setHeader('Content-Type', mimeType);
      res.setHeader('Content-Disposition', `inline; filename="worker-doc-${docId}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(200).send(buffer);
    } catch (err) {
      next(err);
    }
  };

  public verifySkill = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const adminUserId = req.user!.userId;
      const callerRole = req.user!.activeRole;
      const skillId = req.params.skillId;
      const clientInfo = this.extractClientInfo(req);

      const result = await this.adminService.verifyWorkerSkill(
        adminUserId,
        skillId,
        clientInfo,
        callerRole
      );
      ApiResponse.success(res, result, 'Worker skill verified successfully');
    } catch (err) {
      next(err);
    }
  };

  public rejectSkill = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const adminUserId = req.user!.userId;
      const callerRole = req.user!.activeRole;
      const skillId = req.params.skillId;
      const { reason } = req.body;
      const clientInfo = this.extractClientInfo(req);

      const result = await this.adminService.rejectWorkerSkill(
        adminUserId,
        skillId,
        reason,
        clientInfo,
        callerRole
      );
      ApiResponse.success(res, result, 'Worker skill rejected successfully');
    } catch (err) {
      next(err);
    }
  };

  // ==========================================================================
  // 3. Worker Lifecycle Actions (Approve, Reject, Suspend, Reactivate)
  // ==========================================================================

  public approveWorker = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const adminUserId = req.user!.userId;
      const callerRole = req.user!.activeRole;
      const workerId = req.params.id;
      const clientInfo = this.extractClientInfo(req);

      const result = await this.adminService.approveWorker(
        adminUserId,
        workerId,
        clientInfo,
        callerRole,
        req.body
      );
      ApiResponse.success(res, result, 'Worker profile approved successfully');
    } catch (err) {
      next(err);
    }
  };

  public rejectWorker = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const adminUserId = req.user!.userId;
      const callerRole = req.user!.activeRole;
      const workerId = req.params.id;
      const { reason } = req.body;
      const clientInfo = this.extractClientInfo(req);

      const result = await this.adminService.rejectWorker(
        adminUserId,
        workerId,
        reason,
        clientInfo,
        callerRole
      );
      ApiResponse.success(res, result, 'Worker profile rejected successfully');
    } catch (err) {
      next(err);
    }
  };

  public suspendWorker = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const adminUserId = req.user!.userId;
      const callerRole = req.user!.activeRole;
      const workerId = req.params.id;
      const { reason } = req.body;
      const clientInfo = this.extractClientInfo(req);

      const result = await this.adminService.suspendWorker(
        adminUserId,
        workerId,
        reason,
        clientInfo,
        callerRole
      );
      ApiResponse.success(res, result, 'Worker profile suspended successfully');
    } catch (err) {
      next(err);
    }
  };

  public reactivateWorker = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const adminUserId = req.user!.userId;
      const callerRole = req.user!.activeRole;
      const workerId = req.params.id;
      const clientInfo = this.extractClientInfo(req);

      const result = await this.adminService.reactivateWorker(
        adminUserId,
        workerId,
        clientInfo,
        callerRole
      );
      ApiResponse.success(res, result, 'Worker profile reactivated successfully');
    } catch (err) {
      next(err);
    }
  };
}

export const workerAdminController = new WorkerAdminController();
