import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import rateLimit from 'express-rate-limit';
import { salesRouter } from './routes/sales.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3002;

app.set('trust proxy', 1);

app.use(cors({
  origin: true,
  credentials: true,
}));

app.use(express.json({ limit: '10mb' }));

// High-throughput rate limiter for POS branch terminals
const posLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 300, // Up to 300 requests/min per branch terminal
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/sales', posLimiter);

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'sales-service',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

// Domain routes
app.use('/api/sales', salesRouter);

app.listen(PORT, () => {
  console.log(`🚀 [Sales Microservice] running on port ${PORT}`);
});

export default app;
