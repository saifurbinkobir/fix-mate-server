import { connectDatabase, getDatabase } from '../src/config/db.js';
import { createApp } from '../src/app.js';

// Vercel calls this function for every request. The first call connects to
// MongoDB and builds the Express app; later calls reuse the same app.
let appPromise;

async function buildApp() {
  await connectDatabase();
  const database = getDatabase();

  const paymentsCollection = database.collection('payments');

  // One payment row per Stripe session, even if the success page and the
  // webhook both try to save it.
  await paymentsCollection.createIndex({ stripeSessionId: 1 }, { unique: true });

  return createApp({
    servicesCollection: database.collection('services'),
    usersCollection: database.collection('user'),
    bookingsCollection: database.collection('bookings'),
    paymentsCollection,
  });
}

export default async function handler(request, response) {
  if (!appPromise) {
    appPromise = buildApp();
  }

  const app = await appPromise;
  return app(request, response);
}
