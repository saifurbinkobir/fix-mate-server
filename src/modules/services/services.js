import express from 'express';
import { ObjectId } from 'mongodb';

export function createServicesRouter(servicesCollection, usersCollection) {
  const router = express.Router();

  router.get('/', async (request, response, next) => {
    try {
      const filter = request.query.technicianEmail
        ? { technicianEmail: request.query.technicianEmail }
        : {};
      const services = await servicesCollection.find(filter).sort({ createdAt: -1 }).toArray();
      const formattedServices = services.map((service) => ({ ...service, _id: service._id.toString() }));
      return response.json({ success: true, data: formattedServices });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/:id', async (request, response, next) => {
    try {
      const service = await servicesCollection.findOne({
        _id: new ObjectId(request.params.id),
      });

      if (!service) {
        return response.status(404).json({
          success: false,
          message: 'Service not found.',
        });
      }

      const technician = await usersCollection.findOne(
        { email: service.technicianEmail },
        { projection: { _id: 0, name: 1, image: 1, area: 1, bio: 1 } }
      );

      return response.json({
        success: true,
        data: {
          ...service,
          _id: service._id.toString(),
          technician: technician || {
            name: service.technicianName,
            image: '',
            area: '',
            bio: '',
          },
        },
      });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/', async (request, response, next) => {
    try {
      const service = { ...request.body, approvalStatus: 'pending', isAvailable: true, createdAt: new Date() };
      const result = await servicesCollection.insertOne(service);
      return response.status(201).json({ success: true, data: { ...service, _id: result.insertedId.toString() } });
    } catch (error) {
      return next(error);
    }
  });

  router.patch('/:id', async (request, response, next) => {
    try {
      const { technicianEmail, isAvailable, ...serviceFields } = request.body;
      const updateFields = { ...serviceFields };
      if (typeof isAvailable === 'boolean') updateFields.isAvailable = isAvailable;
      if (Object.keys(serviceFields).length > 0) updateFields.approvalStatus = 'pending';

      const service = await servicesCollection.findOneAndUpdate(
        { _id: new ObjectId(request.params.id), technicianEmail },
        { $set: updateFields },
        { returnDocument: 'after' }
      );

      if (!service) return response.status(404).json({ success: false, message: 'Service not found for this technician.' });
      return response.json({ success: true, data: { ...service, _id: service._id.toString() } });
    } catch (error) {
      return next(error);
    }
  });

  router.delete('/:id', async (request, response, next) => {
    try {
      const result = await servicesCollection.deleteOne({
        _id: new ObjectId(request.params.id),
        technicianEmail: request.body.technicianEmail,
      });

      if (result.deletedCount === 0) return response.status(404).json({ success: false, message: 'Service not found for this technician.' });
      return response.json({ success: true, data: null });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}

export function createAdminServicesRouter(servicesCollection) {
  const router = express.Router();

  router.get('/', async (request, response, next) => {
    try {
      const filter = request.query.approvalStatus ? { approvalStatus: request.query.approvalStatus } : {};
      const services = await servicesCollection.find(filter).sort({ createdAt: -1 }).toArray();
      const statusOrder = { pending: 0, approved: 1, rejected: 2 };
      services.sort((firstService, secondService) =>
        statusOrder[firstService.approvalStatus] - statusOrder[secondService.approvalStatus] ||
        new Date(secondService.createdAt) - new Date(firstService.createdAt)
      );

      return response.json({ success: true, data: services.map((service) => ({ ...service, _id: service._id.toString() })) });
    } catch (error) {
      return next(error);
    }
  });

  router.patch('/:id/approval', async (request, response, next) => {
    try {
      const { approvalStatus } = request.body;
      if (!['approved', 'rejected'].includes(approvalStatus)) {
        return response.status(400).json({ success: false, message: 'Invalid approval status.' });
      }

      const service = await servicesCollection.findOneAndUpdate(
        { _id: new ObjectId(request.params.id) },
        { $set: { approvalStatus } },
        { returnDocument: 'after' }
      );

      if (!service) return response.status(404).json({ success: false, message: 'Service not found.' });
      return response.json({ success: true, data: { ...service, _id: service._id.toString() } });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
