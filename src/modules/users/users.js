import express from 'express';
import { ObjectId } from 'mongodb';

import {
  APPROVAL_STATUSES,
  BOOKING_STATUSES,
  USER_ROLES,
} from '../../config/statusOptions.js';

// Count the documents for each allowed value of one field.
// The result is already in the shape the dashboard charts expect.
async function countByField(collection, field, values) {
  const counts = await Promise.all(
    values.map((value) => collection.countDocuments({ [field]: value }))
  );

  return values.map((value, index) => ({ label: value, count: counts[index] }));
}

export function createAdminUsersRouter(usersCollection, servicesCollection, bookingsCollection) {
  const router = express.Router();

  router.get('/stats', async (request, response, next) => {
    try {
      // Every count runs at the same time so the dashboard loads quickly.
      const [
        totalUsers,
        totalTechnicians,
        pendingServices,
        usersByRole,
        servicesByApproval,
        bookingsByStatus,
      ] = await Promise.all([
        usersCollection.countDocuments(),
        usersCollection.countDocuments({ role: 'technician' }),
        servicesCollection.countDocuments({ approvalStatus: 'pending' }),
        countByField(usersCollection, 'role', USER_ROLES),
        countByField(servicesCollection, 'approvalStatus', APPROVAL_STATUSES),
        countByField(bookingsCollection, 'status', BOOKING_STATUSES),
      ]);

      return response.json({
        success: true,
        data: {
          totalUsers,
          totalTechnicians,
          pendingServices,
          usersByRole,
          servicesByApproval,
          bookingsByStatus,
        },
      });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/users', async (request, response, next) => {
    try {
      const users = await usersCollection.find({}).sort({ createdAt: -1 }).toArray();
      const formattedUsers = users.map((user) => ({
        _id: user._id.toString(), name: user.name, email: user.email,
        image: user.image || '', role: user.role || 'customer', createdAt: user.createdAt,
      }));
      return response.json({ success: true, data: formattedUsers });
    } catch (error) {
      return next(error);
    }
  });

  router.patch('/users/:id/role', async (request, response, next) => {
    try {
      const { role } = request.body;
      if (!['customer', 'technician', 'admin'].includes(role)) {
        return response.status(400).json({ success: false, message: 'Invalid user role.' });
      }
      if (!ObjectId.isValid(request.params.id)) {
        return response.status(400).json({ success: false, message: 'Invalid user id.' });
      }

      const user = await usersCollection.findOne({ _id: new ObjectId(request.params.id) });
      if (!user) return response.status(404).json({ success: false, message: 'User not found.' });
      // The admin's own email comes from the token, so this check cannot be bypassed.
      if (user.email === request.user.email) return response.status(400).json({ success: false, message: 'You cannot change your own role.' });

      const updatedUser = await usersCollection.findOneAndUpdate(
        { _id: user._id },
        { $set: { role, updatedAt: new Date() } },
        { returnDocument: 'after' }
      );

      return response.json({ success: true, data: {
        _id: updatedUser._id.toString(), name: updatedUser.name, email: updatedUser.email,
        image: updatedUser.image || '', role: updatedUser.role, createdAt: updatedUser.createdAt,
      } });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
