import express from 'express';
import { ObjectId } from 'mongodb';

export function createAdminUsersRouter(usersCollection, servicesCollection) {
  const router = express.Router();

  router.get('/stats', async (request, response, next) => {
    try {
      const [totalUsers, totalTechnicians, pendingServices] = await Promise.all([
        usersCollection.countDocuments(),
        usersCollection.countDocuments({ role: 'technician' }),
        servicesCollection.countDocuments({ approvalStatus: 'pending' }),
      ]);
      return response.json({ success: true, data: { totalUsers, totalTechnicians, pendingServices } });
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
      const { role, adminEmail } = request.body;
      if (!['customer', 'technician', 'admin'].includes(role)) {
        return response.status(400).json({ success: false, message: 'Invalid user role.' });
      }

      const user = await usersCollection.findOne({ _id: new ObjectId(request.params.id) });
      if (!user) return response.status(404).json({ success: false, message: 'User not found.' });
      if (user.email === adminEmail) return response.status(400).json({ success: false, message: 'You cannot change your own role.' });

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
