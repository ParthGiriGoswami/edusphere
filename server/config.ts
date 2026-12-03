import crypto from 'node:crypto';
import path from 'node:path';

const ephemeralSessionSecret = crypto.randomBytes(32).toString('hex');
const ephemeralWebhookSecret = crypto.randomBytes(32).toString('hex');

export const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 3000),
  sqlitePath: process.env.SQLITE_PATH || path.resolve(process.cwd(), 'data', 'edusphere.db'),
  analyticsServiceUrl: process.env.ANALYTICS_SERVICE_URL || '',
  sessionSecret: process.env.SESSION_SECRET || ephemeralSessionSecret,
  paymentWebhookSecret: process.env.PAYMENT_WEBHOOK_SECRET || ephemeralWebhookSecret,
  sessionTtlSeconds: 60 * 60 * 12, // 12 hours
  appUrl: process.env.APP_URL || 'http://localhost:3000',
};
