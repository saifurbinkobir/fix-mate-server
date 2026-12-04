import { MongoClient } from 'mongodb';

import { env } from './env.js';

const client = new MongoClient(env.mongodbUri);
let database;

export async function connectDatabase() {
  await client.connect();
  database = client.db('fixmate');
  return database;
}

export function getDatabase() {
  if (!database) {
    throw new Error('Database connection has not been established');
  }

  return database;
}
