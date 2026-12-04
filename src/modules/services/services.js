import express from 'express';
import { ObjectId } from 'mongodb';

import { verifyTechnician, verifyToken } from '../../middleware/auth.js';
import {
  MAX_PUBLIC_SERVICES,
  SERVICE_CATEGORIES,
  SERVICE_MODES,
  SERVICE_SORT_OPTIONS,
} from '../../config/serviceOptions.js';

function formatService(service) {
  return { ...service, _id: service._id.toString() };
}

function formatServices(services) {
  return services.map(formatService);
}

// Search text goes into a MongoDB regex, so regex characters must be escaped.
// Without this, a search like "a+b" could behave in unexpected ways.
function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Build the MongoDB filter for public pages. Public services must always be
// approved and available. Invalid filter values are ignored instead of
// breaking the request.
function buildPublicServiceFilter(query) {
  const filter = { approvalStatus: 'approved', isAvailable: true };

  const search = typeof query.search === 'string' ? query.search.trim() : '';
  if (search) {
    const safeSearch = escapeRegex(search.slice(0, 100));
    filter.$or = [
      { title: { $regex: safeSearch, $options: 'i' } },
      { category: { $regex: safeSearch, $options: 'i' } },
    ];
  }

  if (SERVICE_CATEGORIES.includes(query.category)) {
    filter.category = query.category;
  }

  // The guide calls this query parameter "serviceMode"; the client guide
  // calls it "mode". Accept both so either URL works.
  const serviceMode = query.serviceMode ?? query.mode;
  if (SERVICE_MODES.includes(serviceMode)) {
    filter.serviceMode = serviceMode;
  }

  return filter;
}

function resolveServiceSort(sortValue) {
  return SERVICE_SORT_OPTIONS[sortValue] ?? SERVICE_SORT_OPTIONS.newest;
}

function resolveServiceLimit(limitValue) {
  const limit = Number(limitValue);
  if (!Number.isInteger(limit) || limit < 1) {
    return 0; // 0 means "do not limit the results".
  }
  return Math.min(limit, MAX_PUBLIC_SERVICES);
}

export function createServicesRouter(servicesCollection, usersCollection) {
  const router = express.Router();

  router.get('/', async (request, response, next) => {
    try {
      // Public browse page: search, filter and sort inside MongoDB.
      const filter = buildPublicServiceFilter(request.query);
      const sort = resolveServiceSort(request.query.sort);
      const limit = resolveServiceLimit(request.query.limit);

      let cursor = servicesCollection.find(filter).sort(sort);
      if (limit > 0) {
        cursor = cursor.limit(limit);
      }

      const services = await cursor.toArray();
      return response.json({ success: true, data: formatServices(services) });
    } catch (error) {
      return next(error);
    }
  });

  // The technician dashboard lists its own services. The owner comes from the
  // token, so no email is accepted from the browser.
  router.get('/mine', verifyToken, verifyTechnician, async (request, response, next) => {
    try {
      const services = await servicesCollection
        .find({ technicianEmail: request.user.email })
        .sort({ createdAt: -1 })
        .toArray();
      return response.json({ success: true, data: formatServices(services) });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/:id', async (request, response, next) => {
    try {
      // A malformed id can never match a service, so treat it as not found.
      if (!ObjectId.isValid(request.params.id)) {
        return response.status(404).json({ success: false, message: 'Service not found.' });
      }

      // Public details only exist for approved and available services.
      const service = await servicesCollection.findOne({
        _id: new ObjectId(request.params.id),
        approvalStatus: 'approved',
        isAvailable: true,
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

  router.post('/', verifyToken, verifyTechnician, async (request, response, next) => {
    try {
      // The owner always comes from the token, never from the request body.
      const technician = await usersCollection.findOne({ email: request.user.email });
      if (!technician) {
        return response.status(404).json({ success: false, message: 'Technician account not found.' });
      }

      const {
        title, category, description, image, basePrice, estimatedDuration,
        serviceMode, serviceArea,
      } = request.body;

      const service = {
        title,
        category,
        description,
        image,
        basePrice,
        estimatedDuration,
        serviceMode,
        serviceArea,
        technicianName: technician.name,
        technicianEmail: request.user.email,
        approvalStatus: 'pending',
        isAvailable: true,
        createdAt: new Date(),
      };

      const result = await servicesCollection.insertOne(service);
      return response.status(201).json({ success: true, data: { ...service, _id: result.insertedId.toString() } });
    } catch (error) {
      return next(error);
    }
  });

  router.patch('/:id', verifyToken, verifyTechnician, async (request, response, next) => {
    try {
      const { technicianEmail, technicianName, isAvailable, ...serviceFields } = request.body;
      const updateFields = { ...serviceFields };
      if (typeof isAvailable === 'boolean') updateFields.isAvailable = isAvailable;
      if (Object.keys(serviceFields).length > 0) updateFields.approvalStatus = 'pending';

      // technicianEmail comes from the token, so a technician can only edit
      // services they own.
      const service = await servicesCollection.findOneAndUpdate(
        { _id: new ObjectId(request.params.id), technicianEmail: request.user.email },
        { $set: updateFields },
        { returnDocument: 'after' }
      );

      if (!service) return response.status(404).json({ success: false, message: 'Service not found for this technician.' });
      return response.json({ success: true, data: { ...service, _id: service._id.toString() } });
    } catch (error) {
      return next(error);
    }
  });

  router.delete('/:id', verifyToken, verifyTechnician, async (request, response, next) => {
    try {
      const result = await servicesCollection.deleteOne({
        _id: new ObjectId(request.params.id),
        technicianEmail: request.user.email,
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
