import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { inventoryRouter } from './routes/inventory.js';
import { EventBus } from '../../common/src/eventBus.js';
import { query } from '../../common/src/db.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3003;

app.set('trust proxy', 1);

app.use(cors({
  origin: true,
  credentials: true,
}));

app.use(express.json());

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'inventory-service',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

app.use('/api/inventory', inventoryRouter);

// Start EventBus Consumer for async stock deduction
EventBus.subscribe('SALE_COMPLETED', async (event) => {
  console.log(`[InventoryService] Processing stock deduction for sale: ${event.payload.invoiceNumber}`);
  const { saleId, locationId, items } = event.payload;

  for (const item of items) {
    if (!item.batchId) continue;
    try {
      // Deduct stock from the batch
      const deductRes = await query(
        `UPDATE batches 
         SET quantity = GREATEST(0, quantity - $1), updated_at = NOW() 
         WHERE id = $2 AND location_id = $3
         RETURNING quantity, min_stock_alert, medicine_id`,
        [item.quantity, item.batchId, locationId]
      );

      // Record stock movement
      await query(
        `INSERT INTO stock_movements (
          id, batch_id, location_id, type, quantity, reference_id, created_at
        ) VALUES (
          gen_random_uuid(), $1, $2, 'sale', $3, $4, NOW()
        )`,
        [item.batchId, locationId, -item.quantity, saleId]
      );

      // Check for low stock alert
      if (deductRes.rows.length > 0) {
        const batch = deductRes.rows[0];
        if (batch.quantity <= (batch.min_stock_alert || 10)) {
          EventBus.publish('LOW_STOCK_ALERT', {
            batchId: item.batchId,
            medicineId: batch.medicine_id,
            locationId,
            remainingStock: batch.quantity,
          });
        }
      }
    } catch (err) {
      console.error(`[InventoryService Error] Failed to deduct stock for batch ${item.batchId}:`, err);
    }
  }
});

app.listen(PORT, () => {
  console.log(`🚀 [Inventory Microservice] running on port ${PORT}`);
});

export default app;
