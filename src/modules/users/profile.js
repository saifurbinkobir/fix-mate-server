import express from 'express';

import { verifyToken } from '../../middleware/auth.js';

export function createUserProfileRouter(usersCollection) {
  const router = express.Router();

  router.patch('/profile', verifyToken, async (request, response, next) => {
    try {
      const { name, phone, area, bio, image } = request.body;
      const profileValues = [name, phone, area, bio, image];
      if (!request.user.email ||
          profileValues.some((value) => typeof value !== 'string')) {
        return response.status(400).json({
          success: false,
          message: 'Provide a valid name, phone, area, bio, and image value.',
        });
      }
      if (!name.trim()) {
        return response.status(400).json({
          success: false,
          message: 'Name cannot be empty.',
        });
      }

      // The email comes from the token, so a user can only edit their own profile.
      const updatedUser = await usersCollection.findOneAndUpdate(
        { email: request.user.email },
        {
          $set: {
            name: name.trim(),
            phone: phone.trim(),
            area: area.trim(),
            bio: bio.trim(),
            image: image.trim(),
            updatedAt: new Date(),
          },
        },
        { returnDocument: 'after' }
      );

      if (!updatedUser) {
        return response.status(404).json({
          success: false,
          message: 'User profile was not found.',
        });
      }

      return response.json({
        success: true,
        data: {
          name: updatedUser.name,
          email: updatedUser.email,
          role: updatedUser.role || 'customer',
          phone: updatedUser.phone || '',
          area: updatedUser.area || '',
          bio: updatedUser.bio || '',
          image: updatedUser.image || '',
        },
      });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
