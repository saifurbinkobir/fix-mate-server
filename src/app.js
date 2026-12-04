import express from 'express';
import cors from 'cors';

import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createAdminServicesRouter, createServicesRouter } from './modules/services/services.js';
import { createAdminUsersRouter } from './modules/users/users.js';

export function createApp({ servicesCollection, usersCollection }) {
  const app = express();
  app.use(cors({ origin: env.clientUrl }));
  app.use(express.json());

  app.get('/', (request, response) => response.send('Fix Mate server is running'));
  app.use('/api/services', createServicesRouter(servicesCollection, usersCollection));
  app.use('/api/admin/services', createAdminServicesRouter(servicesCollection));
  app.use('/api/admin', createAdminUsersRouter(usersCollection, servicesCollection));
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
