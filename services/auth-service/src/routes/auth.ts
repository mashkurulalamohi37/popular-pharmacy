import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query } from '../../common/src/db.js';
import { redis } from '../../common/src/redis.js';
import { authenticateToken, AuthenticatedRequest } from '../../common/src/middleware.js';

export const authRouter = Router();

const JWT_SECRET = process.env.JWT_SECRET || 'mediflow-jwt-secret-key-production';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

/**
 * POST /api/auth/login - Centralized IAM login
 */
authRouter.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const userRes = await query(
      `SELECT u.id, u.email, u.password_hash, u.role, u.tenant_id, u.is_active,
              p.full_name, p.assigned_location_id as location_id,
              t.name as tenant_name, t.company_code
       FROM users u
       LEFT JOIN profiles p ON u.id = p.id
       LEFT JOIN tenants t ON u.tenant_id = t.id
       WHERE LOWER(u.email) = LOWER($1) AND (u.is_active = true OR u.is_active IS NULL)
       LIMIT 1`,
      [email.trim()]
    );

    if (userRes.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const user = userRes.rows[0];

    // Verify password hash
    const isValid = await bcrypt.compare(password, user.password_hash);
    if (!isValid) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    // Sign JWT with branch and tenant scoping
    const tokenPayload = {
      id: user.id,
      email: user.email,
      role: user.role || 'staff',
      tenant_id: user.tenant_id,
      location_id: user.location_id,
      branch_id: user.location_id,
    };

    const token = jwt.sign(tokenPayload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });

    // Store active session token in Redis
    try {
      await redis.set(`session:${user.id}`, token, 'EX', 7 * 24 * 3600);
    } catch {
      // Non-fatal if Redis is transiently unavailable
    }

    res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        fullName: user.full_name,
        tenantId: user.tenant_id,
        tenantName: user.tenant_name,
        companyCode: user.company_code,
        locationId: user.location_id,
      },
    });
  } catch (error: any) {
    console.error('[AuthService Error] login:', error);
    res.status(500).json({ error: error.message || 'Login failed' });
  }
});

/**
 * GET /api/auth/profile - Fetch current profile
 */
authRouter.get('/profile', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user?.id;

    const profileRes = await query(
      `SELECT u.id, u.email, u.role, u.tenant_id, p.full_name, p.assigned_location_id,
              l.name as location_name
       FROM users u
       LEFT JOIN profiles p ON u.id = p.id
       LEFT JOIN locations l ON p.assigned_location_id = l.id
       WHERE u.id = $1`,
      [userId]
    );

    if (profileRes.rows.length === 0) {
      return res.status(404).json({ error: 'User profile not found' });
    }

    res.json(profileRes.rows[0]);
  } catch (error: any) {
    console.error('[AuthService Error] profile:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch profile' });
  }
});

/**
 * POST /api/auth/logout - Revoke session
 */
authRouter.post('/logout', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user?.id;
    if (userId) {
      await redis.del(`session:${userId}`);
    }
    res.json({ message: 'Logged out successfully' });
  } catch (error: any) {
    console.error('[AuthService Error] logout:', error);
    res.status(500).json({ error: 'Failed to logout' });
  }
});
