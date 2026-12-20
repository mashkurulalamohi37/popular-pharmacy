import express from 'express';
import { authenticateWithTenant } from '../middleware/auth-with-tenant.js';
import { getReqTenantId } from '../lib/tenant-scope.js';
import { getSafeErrorMessage } from '../lib/errors.js';
import { getPharmacyDashboardStats, type DashboardFilterOptions } from '../lib/pharmacy-dashboard.js';

const router = express.Router();

router.use(...authenticateWithTenant);

router.get('/', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const period = (req.query.period as any) || '3d';
    const startDate = req.query.startDate as string | undefined;
    const endDate = req.query.endDate as string | undefined;
    const branch = req.query.branch as string | undefined;
    const outletId = req.query.outletId as string | undefined;

    const options: DashboardFilterOptions = {
      period,
      startDate,
      endDate,
      branch,
      outletId,
    };

    const stats = await getPharmacyDashboardStats(tenantId, options);
    res.json(stats);
  } catch (error) {
    console.error('Pharmacy dashboard error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'Failed to load dashboard') });
  }
});

export default router;
