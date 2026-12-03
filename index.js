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

app.use(cors({ origin: process.env.CLIENT_URL}));
app.use(express.json());

const client = new MongoClient(mongodbUri);

app.get('/', (req, res) => {
  res.send('Fix Mate server is running');
});

async function startServer() {
  try {
    await client.connect();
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
