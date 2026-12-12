import { Request, Response, NextFunction } from 'express';
import { kycConfigService, KycConfigService } from './services/kyc-config.service';
import { ApiResponse } from '../../common/utils/api-response.util';

export class KycConfigController {
  constructor(private service: KycConfigService = kycConfigService) {}

  private ctx(req: Request) {
    return {
      ipAddress: req.ip || req.socket.remoteAddress,
      userAgent: req.headers['user-agent'],
    };
  }

  public listDocumentTypes = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const includeInactive = req.query.includeInactive === 'true';
      const result = await this.service.listDocumentTypes(includeInactive);
      ApiResponse.success(res, result, 'KYC document types retrieved successfully');
    } catch (err) {
      next(err);
    }
  };

  public createDocumentType = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.service.createDocumentType(req.user!.userId, req.body, this.ctx(req));
      ApiResponse.created(res, result, 'KYC document type created successfully');
    } catch (err) {
      next(err);
    }
  };

  public listRules = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.service.listRules({
        roleName: req.query.roleName as string | undefined,
        profileType: req.query.profileType as string | undefined,
        isActive: req.query.isActive !== undefined ? req.query.isActive === 'true' || (req.query.isActive as any) === true : undefined,
      });
      ApiResponse.success(res, result, 'KYC requirement rules retrieved successfully');
    } catch (err) {
      next(err);
    }
  };

  public upsertRule = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.service.upsertRule(req.user!.userId, req.body, this.ctx(req));
      ApiResponse.created(res, result, 'KYC requirement rule saved successfully');
    } catch (err) {
      next(err);
    }
  };

  public updateRule = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.service.updateRule(
        req.user!.userId,
        req.params.id,
        req.body,
        this.ctx(req)
      );
      ApiResponse.success(res, result, 'KYC requirement rule updated successfully');
    } catch (err) {
      next(err);
    }
  };

  public deleteRule = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.service.deleteRule(req.user!.userId, req.params.id, this.ctx(req));
      ApiResponse.success(res, result, 'KYC requirement rule deleted successfully');
    } catch (err) {
      next(err);
    }
  };

  public getVerificationQueuesSummary = async (
    _req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const summary = await this.service.getVerificationQueueSummary();
      ApiResponse.success(res, summary, 'Admin verification queue summary retrieved successfully');
    } catch (err) {
      next(err);
    }
  };

  public listPermissions = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const perms = await this.service.listPermissions();
      ApiResponse.success(res, perms, 'Permissions retrieved successfully');
    } catch (err) {
      next(err);
    }
  };

  public assignPermission = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.service.assignPermissionToRole(
        req.user!.userId,
        req.params.roleId,
        req.body.permissionCode
      );
      ApiResponse.success(res, result, 'Permission assigned to role successfully');
    } catch (err) {
      next(err);
    }
  };
}

export const kycConfigController = new KycConfigController();
