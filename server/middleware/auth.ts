import jwt from 'jsonwebtoken';
import { Request, Response, NextFunction } from 'express';

const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret) {
  throw new Error('JWT_SECRET environment variable is required. Please set it in your .env file.');
}

export interface JwtPayload {
  userId: string;
  email?: string;
  tenantId?: string;
  membershipId?: string;
  tenantRole?: string;
}

export const authenticateToken = (req: Request, res: Response, next: NextFunction) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  jwt.verify(token, jwtSecret, (err, decoded) => {
    if (err) {
      return res.status(403).json({ error: 'Invalid or expired token' });
    }
    const payload = decoded as JwtPayload;
    req.user = {
      userId: payload.userId,
      email: payload.email,
      tenantId: payload.tenantId,
      membershipId: payload.membershipId,
      tenantRole: payload.tenantRole,
    };
    if (payload.tenantId) {
      req.tenantId = payload.tenantId;
    }
    next();
  });
};
