import express from 'express';
import { authenticateWithTenant } from '../middleware/auth-with-tenant.js';
import { getReqTenantId } from '../lib/tenant-scope.js';
import { getSafeErrorMessage } from '../lib/errors.js';
import { getPharmacyDashboardStats } from '../lib/pharmacy-dashboard.js';

const router = express.Router();

router.use(...authenticateWithTenant);

router.get('/', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const stats = await getPharmacyDashboardStats(tenantId);
    res.json(stats);
  } catch (error) {
    console.error('Pharmacy dashboard error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'Failed to load dashboard') });
  }
});

export default router;
