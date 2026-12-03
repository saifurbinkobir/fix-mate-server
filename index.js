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

app.get('/', (request, response) => {
  response.send('Fix Mate server is running');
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
    servicesCollection = client.db('fixmate').collection('services');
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
