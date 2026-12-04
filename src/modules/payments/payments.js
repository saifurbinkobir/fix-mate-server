import express from 'express';
import { ObjectId } from 'mongodb';
import Stripe from 'stripe';

import { env } from '../../config/env.js';
import { verifyCustomer, verifyToken } from '../../middleware/auth.js';

function formatPayment(payment) {
  return { ...payment, _id: payment._id.toString() };
}

function validId(id) {
  return ObjectId.isValid(id);
}

// The Stripe client is created only when a secret key exists, so the server can
// still start (and show a clear error) if the key is missing.
function createStripeClient() {
  if (!env.stripeSecretKey) {
    return null;
  }
  return new Stripe(env.stripeSecretKey);
}

// Save one payment and mark its booking as paid, at most once.
// The success page and the webhook both call this, so a duplicate call must
// return the existing payment instead of creating a second row.
async function savePaymentOnce(paymentsCollection, bookingsCollection, session) {
  const existingPayment = await paymentsCollection.findOne({ stripeSessionId: session.id });
  if (existingPayment) {
    return formatPayment(existingPayment);
  }

  const bookingId = session.metadata?.bookingId;
  if (!bookingId || !validId(bookingId)) {
    return null;
  }

  const booking = await bookingsCollection.findOne({ _id: new ObjectId(bookingId) });
  if (!booking) {
    return null;
  }

  const paymentDocument = {
    bookingId,
    serviceTitle: booking.serviceTitle,
    customerName: booking.customerName,
    customerEmail: booking.customerEmail,
    technicianName: booking.technicianName,
    technicianEmail: booking.technicianEmail,
    // The amount always comes from the booking, never from the browser.
    amount: booking.finalAmount,
    currency: 'usd',
    transactionId:
      typeof session.payment_intent === 'string' ? session.payment_intent : '',
    stripeSessionId: session.id,
    paymentStatus: 'paid',
    paidAt: new Date(),
  };

  try {
    const result = await paymentsCollection.insertOne(paymentDocument);
    paymentDocument._id = result.insertedId;
  } catch (error) {
    // A duplicate key means another request already saved this session.
    // That is a success for us, so return the saved payment instead.
    if (error.code === 11000) {
      const savedPayment = await paymentsCollection.findOne({ stripeSessionId: session.id });
      if (savedPayment) {
        return formatPayment(savedPayment);
      }
    }
    throw error;
  }

  // Only this booking's unpaid status is changed, so a repeat call does nothing.
  await bookingsCollection.updateOne(
    { _id: new ObjectId(bookingId), paymentStatus: 'unpaid' },
    { $set: { paymentStatus: 'paid' } }
  );

  return formatPayment(paymentDocument);
}

export function createPaymentsRouter(bookingsCollection, paymentsCollection) {
  const router = express.Router();

  router.post('/create-checkout-session', verifyToken, verifyCustomer, async (request, response, next) => {
    try {
      const stripe = createStripeClient();
      if (!stripe) {
        return response.status(500).json({ success: false, message: 'Stripe is not configured on the server.' });
      }

      // The customer always comes from the token, never from the request body.
      const { bookingId } = request.body;
      const customerEmail = request.user.email;

      if (!validId(bookingId)) {
        return response.status(400).json({ success: false, message: 'A valid booking is required.' });
      }

      const booking = await bookingsCollection.findOne({ _id: new ObjectId(bookingId) });
      if (!booking) {
        return response.status(404).json({ success: false, message: 'Booking not found.' });
      }

      // Only the customer who owns the booking may pay for it.
      if (booking.customerEmail !== customerEmail) {
        return response.status(403).json({ success: false, message: 'You can only pay for your own bookings.' });
      }

      if (booking.status !== 'completed') {
        return response.status(400).json({ success: false, message: 'You can pay only after the job is completed.' });
      }

      if (booking.paymentStatus === 'paid') {
        return response.status(409).json({ success: false, message: 'This booking is already paid.' });
      }

      if (!Number.isFinite(booking.finalAmount) || booking.finalAmount <= 0) {
        return response.status(400).json({ success: false, message: 'This booking has no payable amount yet.' });
      }

      const session = await stripe.checkout.sessions.create({
        mode: 'payment',
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: 'usd',
              // Stripe expects the smallest unit, so $45.50 becomes 4550.
              unit_amount: Math.round(booking.finalAmount * 100),
              product_data: { name: booking.serviceTitle },
            },
          },
        ],
        success_url: `${env.clientUrl}/dashboard/customer/payments/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${env.clientUrl}/dashboard/customer/payments/cancel`,
        metadata: { bookingId: booking._id.toString(), customerEmail: booking.customerEmail },
      });

      return response.json({ success: true, data: { url: session.url, sessionId: session.id } });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/verify', verifyToken, verifyCustomer, async (request, response, next) => {
    try {
      const stripe = createStripeClient();
      if (!stripe) {
        return response.status(500).json({ success: false, message: 'Stripe is not configured on the server.' });
      }

      const sessionId = request.query.session_id;
      if (typeof sessionId !== 'string' || !sessionId) {
        return response.status(400).json({ success: false, message: 'A Stripe session id is required.' });
      }

      const session = await stripe.checkout.sessions.retrieve(sessionId);

      // A customer can only confirm a session that belongs to them.
      if (session.metadata?.customerEmail !== request.user.email) {
        return response.status(403).json({ success: false, message: 'This payment belongs to another customer.' });
      }

      if (session.payment_status !== 'paid') {
        return response.status(400).json({ success: false, message: 'This payment has not been completed yet.' });
      }

      const payment = await savePaymentOnce(paymentsCollection, bookingsCollection, session);
      if (!payment) {
        return response.status(404).json({ success: false, message: 'The booking for this payment was not found.' });
      }

      return response.json({ success: true, data: payment });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/my', verifyToken, verifyCustomer, async (request, response, next) => {
    try {
      const customerEmail = request.user.email;

      const payments = await paymentsCollection
        .find({ customerEmail })
        .sort({ paidAt: -1 })
        .toArray();

      return response.json({ success: true, data: payments.map(formatPayment) });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}

// The admin transactions page lists every payment and the total revenue.
export function createAdminPaymentsRouter(paymentsCollection) {
  const router = express.Router();

  router.get('/', async (request, response, next) => {
    try {
      const payments = await paymentsCollection.find({}).sort({ paidAt: -1 }).toArray();

      // Revenue is the sum of every saved payment amount.
      const totalRevenue = payments.reduce((total, payment) => total + payment.amount, 0);

      return response.json({
        success: true,
        data: { payments: payments.map(formatPayment), totalRevenue },
      });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}

// The webhook needs the raw request body to check the Stripe signature.
// app.js mounts this route before express.json() for that reason.
export function createPaymentsWebhookHandler(paymentsCollection, bookingsCollection) {
  return async (request, response) => {
    const stripe = createStripeClient();
    if (!stripe || !env.stripeWebhookSecret) {
      return response.status(500).json({ success: false, message: 'The Stripe webhook is not configured.' });
    }

    const signature = request.headers['stripe-signature'];
    let event;

    try {
      event = stripe.webhooks.constructEvent(request.body, signature, env.stripeWebhookSecret);
    } catch (error) {
      return response.status(400).json({ success: false, message: `Invalid webhook signature: ${error.message}` });
    }

    try {
      if (event.type === 'checkout.session.completed') {
        await savePaymentOnce(paymentsCollection, bookingsCollection, event.data.object);
      }
      return response.json({ received: true });
    } catch (error) {
      // A real failure returns 500 so Stripe retries the event later.
      return response.status(500).json({ success: false, message: 'Could not process the webhook event.' });
    }
  };
}
