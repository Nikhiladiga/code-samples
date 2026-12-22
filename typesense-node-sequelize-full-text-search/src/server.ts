import express from 'express';
import cors from 'cors';
import { env } from './config/env';
import { sequelize } from './config/database';
import { initializeTypesense } from './search/collections';
import { runFullSync } from './search/sync';
import { startBackgroundSyncWorker } from './search/worker';

import booksRouter from './routes/books';
import searchRouter from './routes/search';

const app = express();

app.use(cors());
app.use(express.json());

// Routes
app.use('/books', booksRouter);
app.use('/', searchRouter);

async function startServer() {
  try {
    // 1. Connect to PostgreSQL
    console.log('Connecting to PostgreSQL database...');
    await sequelize.authenticate();
    // In production, use migrations instead of sync()
    await sequelize.sync();
    console.log('Database connected and models synced.');

    // 2. Initialize Typesense
    console.log('Initializing Typesense...');
    await initializeTypesense();

    // 3. Run Startup Sync
    console.log('Running startup sync...');
    try {
      await runFullSync();
    } catch (error) {
      console.error('Startup sync failed. The worker will retry.', error);
    }

    // 4. Start Background Worker
    startBackgroundSyncWorker();

    // 5. Start Express API
    app.listen(env.PORT, () => {
      console.log(`Server is running on http://localhost:${env.PORT}`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

startServer();
