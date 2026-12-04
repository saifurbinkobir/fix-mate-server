import express from 'express';
import { ObjectId } from 'mongodb';

import { verifyCustomer, verifyTechnician, verifyToken } from '../../middleware/auth.js';

function formatBooking(booking) {
  return { ...booking, _id: booking._id.toString() };
}

function validId(id) {
  return ObjectId.isValid(id);
}

export function createBookingsRouter(bookingsCollection, servicesCollection, usersCollection) {
  const router = express.Router();

  router.post('/', verifyToken, verifyCustomer, async (request, response, next) => {
    try {
      const { serviceId, customerPhone, address, preferredDate, problemDescription } = request.body;

      // The customer identity always comes from the token.
      const customerEmail = request.user.email;

      if (!validId(serviceId) || !customerPhone || !address || !preferredDate || typeof problemDescription !== 'string' || problemDescription.trim().length < 20) {
        return response.status(400).json({ success: false, message: 'Complete all request fields. Problem description must be at least 20 characters.' });
      }

      const customer = await usersCollection.findOne({ email: customerEmail, role: 'customer' });
      if (!customer) return response.status(403).json({ success: false, message: 'Only customer accounts can request a repair.' });

      const service = await servicesCollection.findOne({ _id: new ObjectId(serviceId), approvalStatus: 'approved', isAvailable: true });
      if (!service) return response.status(404).json({ success: false, message: 'This service is no longer available.' });
      if (service.technicianEmail === customerEmail) return response.status(403).json({ success: false, message: 'You cannot request your own service.' });

      const requestedDate = new Date(preferredDate);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (Number.isNaN(requestedDate.getTime()) || requestedDate < today) {
        return response.status(400).json({ success: false, message: 'Preferred date must be today or later.' });
      }

      const duplicateRequest = await bookingsCollection.findOne({
        serviceId: service._id.toString(),
        customerEmail,
        status: { $in: ['requested', 'accepted', 'in-progress'] },
      });
      if (duplicateRequest) return response.status(409).json({ success: false, message: 'You already have an active request for this service.' });

      const booking = {
        serviceId: service._id.toString(),
        serviceTitle: service.title,
        serviceImage: service.image,
        category: service.category,
        basePrice: service.basePrice,
        technicianName: service.technicianName,
        technicianEmail: service.technicianEmail,
        customerName: customer.name,
        customerEmail,
        customerPhone: customerPhone.trim(),
        address: address.trim(),
        preferredDate: requestedDate,
        problemDescription: problemDescription.trim(),
        status: 'requested',
        finalAmount: service.basePrice,
        paymentStatus: 'unpaid',
      };
      const result = await bookingsCollection.insertOne(booking);
      return response.status(201).json({ success: true, data: formatBooking({ ...booking, _id: result.insertedId }) });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/my', verifyToken, verifyCustomer, async (request, response, next) => {
    try {
      // The email comes from the token, so a customer can never read someone
      // else's bookings by changing the query string.
      const customerEmail = request.user.email;
      const bookings = await bookingsCollection.find({ customerEmail }).sort({ preferredDate: -1 }).toArray();
      return response.json({ success: true, data: bookings.map(formatBooking) });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/technician', verifyToken, verifyTechnician, async (request, response, next) => {
    try {
      const technicianEmail = request.user.email;
      const bookings = await bookingsCollection.find({ technicianEmail }).sort({ preferredDate: 1 }).toArray();
      return response.json({ success: true, data: bookings.map(formatBooking) });
    } catch (error) {
      return next(error);
    }
  });

  router.patch('/:id/cancel', verifyToken, verifyCustomer, async (request, response, next) => {
    try {
      if (!validId(request.params.id)) return response.status(400).json({ success: false, message: 'Invalid booking ID.' });
      // Ownership comes from the token; someone else's booking simply is not found.
      const booking = await bookingsCollection.findOneAndUpdate(
        { _id: new ObjectId(request.params.id), customerEmail: request.user.email, status: 'requested' },
        { $set: { status: 'cancelled' } },
        { returnDocument: 'after' }
      );
      if (!booking) return response.status(404).json({ success: false, message: 'Requested booking was not found or can no longer be cancelled.' });
      return response.json({ success: true, data: formatBooking(booking) });
    } catch (error) {
      return next(error);
    }
  });

  router.patch('/:id/status', verifyToken, verifyTechnician, async (request, response, next) => {
    try {
      if (!validId(request.params.id)) return response.status(400).json({ success: false, message: 'Invalid booking ID.' });
      const { status, finalAmount } = request.body;
      const technicianEmail = request.user.email;
      const booking = await bookingsCollection.findOne({ _id: new ObjectId(request.params.id), technicianEmail });
      if (!booking) return response.status(404).json({ success: false, message: 'Booking was not found for this technician.' });
      const allowedTransitions = { requested: ['accepted', 'rejected'], accepted: ['in-progress'], 'in-progress': ['completed'] };
      if (!allowedTransitions[booking.status]?.includes(status)) {
        return response.status(400).json({ success: false, message: 'This booking status change is not allowed.' });
      }
      if (status === 'completed' && (!Number.isFinite(finalAmount) || finalAmount <= 0)) {
        return response.status(400).json({ success: false, message: 'Final amount must be greater than zero.' });
      }
      const updates = { status };
      if (status === 'completed') updates.finalAmount = finalAmount;
      const updatedBooking = await bookingsCollection.findOneAndUpdate(
        { _id: booking._id, technicianEmail, status: booking.status },
        { $set: updates },
        { returnDocument: 'after' }
      );
      if (!updatedBooking) return response.status(409).json({ success: false, message: 'Booking changed before your update. Refresh and try again.' });
      return response.json({ success: true, data: formatBooking(updatedBooking) });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}

export function createAdminBookingsRouter(bookingsCollection) {
  const router = express.Router();
  router.get('/', async (request, response, next) => {
    try {
      const bookings = await bookingsCollection.find({}).sort({ preferredDate: -1 }).toArray();
      return response.json({ success: true, data: bookings.map(formatBooking) });
    } catch (error) {
      return next(error);
    }
  });
  return router;
}
