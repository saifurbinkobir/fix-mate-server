import express from 'express';
import cors from 'cors';

import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createAdminServicesRouter, createServicesRouter } from './modules/services/services.js';
import { createAdminUsersRouter } from './modules/users/users.js';
import { createUserProfileRouter } from './modules/users/profile.js';
import { createAdminBookingsRouter, createBookingsRouter } from './modules/bookings/bookings.js';

export function createApp({ servicesCollection, usersCollection, bookingsCollection }) {
  const app = express();
  app.use(cors({ origin: env.clientUrl }));
  app.use(express.json());

  app.get('/', (request, response) => response.send('Fix Mate server is running'));
  app.use('/api/users', createUserProfileRouter(usersCollection));
  app.use('/api/services', createServicesRouter(servicesCollection, usersCollection));
  app.use('/api/bookings', createBookingsRouter(bookingsCollection, servicesCollection, usersCollection));
  app.use('/api/admin/bookings', createAdminBookingsRouter(bookingsCollection));
  app.use('/api/admin/services', createAdminServicesRouter(servicesCollection));
  app.use('/api/admin', createAdminUsersRouter(usersCollection, servicesCollection, bookingsCollection));
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

