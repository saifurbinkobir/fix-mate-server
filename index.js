import { connectDatabase, getDatabase } from './src/config/db.js';
import { env } from './src/config/env.js';
import { createApp } from './src/app.js';

async function startServer() {
  try {
    await connectDatabase();
    const database = getDatabase();
    const paymentsCollection = database.collection('payments');

    // One payment row per Stripe session, even if the success page and the
    // webhook both try to save it.
    await paymentsCollection.createIndex({ stripeSessionId: 1 }, { unique: true });

    const app = createApp({
      servicesCollection: database.collection('services'),
      usersCollection: database.collection('user'),
      bookingsCollection: database.collection('bookings'),
      paymentsCollection,
    });

    app.listen(env.port, () => {
      console.log(`Server is running on port ${env.port}`);
    });
  } catch (error) {
    console.error('MongoDB connection failed:', error);
    process.exit(1);
  }
}

startServer();
