import Redis from 'ioredis';
import dotenv from 'dotenv';

dotenv.config();

const redisHost = process.env.REDIS_HOST || 'localhost';
const redisPort = parseInt(process.env.REDIS_PORT || '6379');

// Dedicated connection for publishing
const publisher = new Redis({
  host: redisHost,
  port: redisPort,
  lazyConnect: true,
});

// Dedicated connection for subscribing
const subscriber = new Redis({
  host: redisHost,
  port: redisPort,
  lazyConnect: true,
});

export interface DomainEvent<T = any> {
  id: string;
  eventName: string;
  timestamp: string;
  tenantId?: string;
  branchId?: string;
  payload: T;
}

export class EventBus {
  /**
   * Publish an event to the distributed message bus
   */
  static async publish<T>(eventName: string, payload: T, meta?: { tenantId?: string; branchId?: string }): Promise<void> {
    const event: DomainEvent<T> = {
      id: `evt_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
      eventName,
      timestamp: new Date().toISOString(),
      tenantId: meta?.tenantId,
      branchId: meta?.branchId,
      payload,
    };

    try {
      await publisher.publish(eventName, JSON.stringify(event));
      if (process.env.NODE_ENV === 'development') {
        console.log(`[EventBus] Published "${eventName}"`, { id: event.id });
      }
    } catch (err) {
      console.error(`[EventBus Error] Failed to publish "${eventName}":`, err);
    }
  }

  /**
   * Subscribe to an event stream across microservices
   */
  static async subscribe<T>(eventName: string, handler: (event: DomainEvent<T>) => Promise<void> | void): Promise<void> {
    await subscriber.subscribe(eventName);
    subscriber.on('message', async (channel, message) => {
      if (channel === eventName) {
        try {
          const parsed = JSON.parse(message) as DomainEvent<T>;
          await handler(parsed);
        } catch (err) {
          console.error(`[EventBus Error] Failed to handle event on "${channel}":`, err);
        }
      }
    });
    console.log(`[EventBus] Subscribed to "${eventName}"`);
  }
}
