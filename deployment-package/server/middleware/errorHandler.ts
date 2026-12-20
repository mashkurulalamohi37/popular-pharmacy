import { Request, Response, NextFunction } from 'express';

export interface AppError extends Error {
  statusCode?: number;
  isOperational?: boolean;
}

export const errorHandler = (
  err: AppError,
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const statusCode = err.statusCode || 500;
  const isDevelopment = process.env.NODE_ENV === 'development';

  // Log full error details server-side
  console.error('Error:', {
    message: err.message,
    stack: isDevelopment ? err.stack : undefined,
    statusCode,
    path: req.path,
    method: req.method,
  });

  // Preserve CORS headers if they were set by middleware
  // This ensures CORS headers are present even in error responses
  const origin = req.headers.origin;
  if (origin && !res.getHeader('Access-Control-Allow-Origin')) {
    // Check if origin should be allowed (same logic as main CORS config)
    const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:5600,http://127.0.0.1:5600,http://localhost:5173,http://localhost:5174,http://127.0.0.1:5173,http://127.0.0.1:5174,http://localhost:8080,http://127.0.0.1:8080,http://localhost:8081')
      .split(',')
      .map(o => o.trim());
    
    let allowOrigin = false;
    if (process.env.NODE_ENV !== 'production') {
      if (origin.startsWith('http://localhost:') || 
          origin.startsWith('http://127.0.0.1:') ||
          origin.startsWith('http://0.0.0.0:') ||
          origin.includes('localhost')) {
        allowOrigin = true;
      }
    } else {
      if (allowedOrigins.includes(origin)) {
        allowOrigin = true;
      }
    }
    
    if (allowOrigin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    }
  }

  // Send sanitized error response to client
  res.status(statusCode).json({
    error: isDevelopment 
      ? err.message 
      : statusCode === 500 
        ? 'Internal server error' 
        : err.message || 'An error occurred',
    ...(isDevelopment && { stack: err.stack }),
  });
};

export const asyncHandler = (fn: Function) => {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

