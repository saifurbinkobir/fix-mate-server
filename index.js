import express from 'express';
import cors from 'cors';
import { MongoClient, ObjectId } from 'mongodb';
import 'dotenv/config';

const app = express();
const port = Number(process.env.PORT || 5000);
const mongodbUri = process.env.MONGODB_URI;

if (!mongodbUri) {
  throw new Error('MONGODB_URI is missing');
}

app.use(cors({ origin: process.env.CLIENT_URL }));
app.use(express.json());

const client = new MongoClient(mongodbUri);
let servicesCollection;
let usersCollection;

app.get('/', (request, response) => {
  response.send('Fix Mate server is running');
});

// Return the counts used by the admin overview.
app.get('/api/admin/stats', async (request, response) => {
  try {
    const [totalUsers, totalTechnicians, pendingServices] = await Promise.all([
      usersCollection.countDocuments(),
      usersCollection.countDocuments({ role: 'technician' }),
      servicesCollection.countDocuments({ approvalStatus: 'pending' }),
    ]);

    return response.json({
      success: true,
      data: { totalUsers, totalTechnicians, pendingServices },
    });
  } catch (error) {
    console.error('Unable to load admin stats:', error);
    return response.status(500).json({
      success: false,
      message: 'Unable to load admin stats.',
    });
  }
});

// Return all users for the admin users table.
app.get('/api/admin/users', async (request, response) => {
  try {
    const users = await usersCollection.find({}).sort({ createdAt: -1 }).toArray();
    const formattedUsers = users.map((user) => ({
      _id: user._id.toString(),
      name: user.name,
      email: user.email,
      image: user.image || '',
      role: user.role || 'customer',
      createdAt: user.createdAt,
    }));

    return response.json({ success: true, data: formattedUsers });
  } catch (error) {
    console.error('Unable to load admin users:', error);
    return response.status(500).json({
      success: false,
      message: 'Unable to load users.',
    });
  }
});

// Change a user's role. JWT protection will be added before deployment.
app.patch('/api/admin/users/:id/role', async (request, response) => {
  try {
    const { role, adminEmail } = request.body;
    const validRoles = ['customer', 'technician', 'admin'];

    if (!validRoles.includes(role)) {
      return response.status(400).json({
        success: false,
        message: 'Invalid user role.',
      });
    }

    const user = await usersCollection.findOne({
      _id: new ObjectId(request.params.id),
    });

    if (!user) {
      return response.status(404).json({
        success: false,
        message: 'User not found.',
      });
    }

    if (user.email === adminEmail) {
      return response.status(400).json({
        success: false,
        message: 'You cannot change your own role.',
      });
    }

    const updatedUser = await usersCollection.findOneAndUpdate(
      { _id: user._id },
      { $set: { role, updatedAt: new Date() } },
      { returnDocument: 'after' }
    );

    return response.json({
      success: true,
      data: {
        _id: updatedUser._id.toString(),
        name: updatedUser.name,
        email: updatedUser.email,
        image: updatedUser.image || '',
        role: updatedUser.role,
        createdAt: updatedUser.createdAt,
      },
    });
  } catch (error) {
    console.error('Unable to update user role:', error);
    return response.status(500).json({
      success: false,
      message: 'Unable to update user role.',
    });
  }
});

// Return services for the admin approval table, with pending services first.
app.get('/api/admin/services', async (request, response) => {
  try {
    const approvalStatus = request.query.approvalStatus;
    const filter = approvalStatus ? { approvalStatus } : {};
    const services = await servicesCollection
      .find(filter)
      .sort({ createdAt: -1 })
      .toArray();
    const statusOrder = { pending: 0, approved: 1, rejected: 2 };
    services.sort(
      (firstService, secondService) =>
        statusOrder[firstService.approvalStatus] -
          statusOrder[secondService.approvalStatus] ||
        new Date(secondService.createdAt) - new Date(firstService.createdAt)
    );
    const formattedServices = services.map((service) => ({
      ...service,
      _id: service._id.toString(),
    }));

    return response.json({ success: true, data: formattedServices });
  } catch (error) {
    console.error('Unable to load admin services:', error);
    return response.status(500).json({
      success: false,
      message: 'Unable to load services.',
    });
  }
});

// Approve or reject one service. JWT protection will be added before deployment.
app.patch('/api/admin/services/:id/approval', async (request, response) => {
  try {
    const { approvalStatus } = request.body;
    const validStatuses = ['approved', 'rejected'];

    if (!validStatuses.includes(approvalStatus)) {
      return response.status(400).json({
        success: false,
        message: 'Invalid approval status.',
      });
    }

    const updatedService = await servicesCollection.findOneAndUpdate(
      { _id: new ObjectId(request.params.id) },
      { $set: { approvalStatus } },
      { returnDocument: 'after' }
    );

    if (!updatedService) {
      return response.status(404).json({
        success: false,
        message: 'Service not found.',
      });
    }

    return response.json({
      success: true,
      data: { ...updatedService, _id: updatedService._id.toString() },
    });
  } catch (error) {
    console.error('Unable to update service approval:', error);
    return response.status(500).json({
      success: false,
      message: 'Unable to update service approval.',
    });
  }
});

// Return saved services for the client UI.
app.get('/api/services', async (request, response) => {
  try {
    const filter = request.query.technicianEmail
      ? { technicianEmail: request.query.technicianEmail }
      : {};
    const services = await servicesCollection
      .find(filter)
      .sort({ createdAt: -1 })
      .toArray();
    const formattedServices = services.map((service) => ({
      ...service,
      _id: service._id.toString(),
    }));

    return response.json({ success: true, data: formattedServices });
  } catch (error) {
    console.error('Unable to load services:', error);
    return response.status(500).json({
      success: false,
      message: 'Unable to load services.',
    });
  }
});

// Update one service. Editing a service sends it back for approval.
app.patch('/api/services/:id', async (request, response) => {
  try {
    const serviceId = new ObjectId(request.params.id);
    const { technicianEmail, isAvailable, ...serviceFields } = request.body;
    const updateFields = { ...serviceFields };

    if (typeof isAvailable === 'boolean') {
      updateFields.isAvailable = isAvailable;
    }

    if (Object.keys(serviceFields).length > 0) {
      updateFields.approvalStatus = 'pending';
    }

    const result = await servicesCollection.findOneAndUpdate(
      { _id: serviceId, technicianEmail },
      { $set: updateFields },
      { returnDocument: 'after' }
    );

    if (!result) {
      return response.status(404).json({
        success: false,
        message: 'Service not found for this technician.',
      });
    }

    return response.json({
      success: true,
      data: { ...result, _id: result._id.toString() },
    });
  } catch (error) {
    console.error('Unable to update service:', error);
    return response.status(500).json({
      success: false,
      message: 'Unable to update service.',
    });
  }
});

// Delete one service owned by the technician in the request body.
app.delete('/api/services/:id', async (request, response) => {
  try {
    const serviceId = new ObjectId(request.params.id);
    const result = await servicesCollection.deleteOne({
      _id: serviceId,
      technicianEmail: request.body.technicianEmail,
    });

    if (result.deletedCount === 0) {
      return response.status(404).json({
        success: false,
        message: 'Service not found for this technician.',
      });
    }

    return response.json({ success: true, data: null });
  } catch (error) {
    console.error('Unable to delete service:', error);
    return response.status(500).json({
      success: false,
      message: 'Unable to delete service.',
    });
  }
});

// Save the fields submitted by the Add Service form.
app.post('/api/services', async (request, response) => {
  try {
    const service = {
      ...request.body,
      approvalStatus: 'pending',
      isAvailable: true,
      createdAt: new Date(),
    };

    const result = await servicesCollection.insertOne(service);

    return response.status(201).json({
      success: true,
      data: {
        ...service,
        _id: result.insertedId.toString(),
      },
    });
  } catch (error) {
    console.error('Unable to save service:', error);
    return response.status(500).json({
      success: false,
      message: 'Unable to save service.',
    });
  }
});

async function startServer() {
  try {
    await client.connect();
    const database = client.db('fixmate');
    servicesCollection = database.collection('services');
    usersCollection = database.collection('user');
    console.log('Successfully connected to MongoDB');

    app.listen(port, () => {
      console.log(`Server is running on port ${port}`);
    });
  } catch (error) {
    console.error('MongoDB connection failed:', error);
    process.exit(1);
  }
}

startServer();
