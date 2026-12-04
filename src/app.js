import express from 'express';
import cors from 'cors';

import { env } from './config/env.js';
import { verifyAdmin, verifyToken } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createAdminServicesRouter, createServicesRouter } from './modules/services/services.js';
import { createAdminUsersRouter } from './modules/users/users.js';
import { createUserProfileRouter } from './modules/users/profile.js';
import { createAdminBookingsRouter, createBookingsRouter } from './modules/bookings/bookings.js';
import {
  createAdminPaymentsRouter,
  createPaymentsRouter,
  createPaymentsWebhookHandler,
} from './modules/payments/payments.js';

export function createApp({ servicesCollection, usersCollection, bookingsCollection, paymentsCollection }) {
  const app = express();
  app.use(cors({ origin: env.clientUrl }));

  // The Stripe webhook must receive the raw body, so it is registered before
  // express.json(). Changing this order breaks signature verification.
  app.post(
    '/api/payments/webhook',
    express.raw({ type: 'application/json' }),
    createPaymentsWebhookHandler(paymentsCollection, bookingsCollection)
  );

  app.use(express.json());

  app.get('/', (request, response) => response.send('Fix Mate server is running'));
  app.use('/api/users', createUserProfileRouter(usersCollection));
  app.use('/api/services', createServicesRouter(servicesCollection, usersCollection));
  app.use('/api/bookings', createBookingsRouter(bookingsCollection, servicesCollection, usersCollection));
  app.use('/api/payments', createPaymentsRouter(bookingsCollection, paymentsCollection));
  // Every admin route needs a valid token with the admin role.
  app.use('/api/admin/bookings', verifyToken, verifyAdmin, createAdminBookingsRouter(bookingsCollection));
  app.use('/api/admin/payments', verifyToken, verifyAdmin, createAdminPaymentsRouter(paymentsCollection));
  app.use('/api/admin/services', verifyToken, verifyAdmin, createAdminServicesRouter(servicesCollection));
  app.use('/api/admin', verifyToken, verifyAdmin, createAdminUsersRouter(usersCollection, servicesCollection, bookingsCollection));
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

