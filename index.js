import express from 'express';
import cors from 'cors';
import { MongoClient } from 'mongodb';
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
    const services = await servicesCollection
      .find({})
      .sort({ createdAt: -1 })
      .toArray();

    return response.json({ success: true, data: services });
  } catch (error) {
    console.error('Unable to load services:', error);
    return response.status(500).json({
      success: false,
      message: 'Unable to load services.',
    });
  }
});

// Save the fields submitted by the Add Service form.
app.post('/api/services', async (request, response) => {
  try {
    const service = {
      ...request.body,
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
