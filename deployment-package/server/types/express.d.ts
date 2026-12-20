import { Request } from 'express';

declare global {
  namespace Express {
    interface Request {
      user?: {
        userId: string;
        email?: string;
        tenantId?: string;
        role?: string;
        [key: string]: unknown;
      };
      tenantId?: string;
      tenantMemberRole?: string;
      membershipId?: string;
      membershipStatus?: string;
      branchId?: string;
      isPlatformAdmin?: boolean;
      tenantPendingApproval?: boolean;
      dbClient?: import('pg').PoolClient;
    }
  }
}

export {};
