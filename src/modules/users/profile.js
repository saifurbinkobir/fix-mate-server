import express from 'express';

export function createUserProfileRouter(usersCollection) {
  const router = express.Router();

  router.patch('/profile', async (request, response, next) => {
    try {
      const { email, name, phone, area, bio, image } = request.body;
      const profileValues = [name, phone, area, bio, image];
      if (typeof email !== 'string' || !email.trim() ||
          profileValues.some((value) => typeof value !== 'string')) {
        return response.status(400).json({
          success: false,
          message: 'Provide a valid email, name, phone, area, bio, and image value.',
        });
      }
      if (!name.trim()) {
        return response.status(400).json({
          success: false,
          message: 'Name cannot be empty.',
        });
      }

      const updatedUser = await usersCollection.findOneAndUpdate(
        { email: email.trim() },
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
