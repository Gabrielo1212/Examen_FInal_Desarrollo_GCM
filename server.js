import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import apiRouter from './routes/api.js';
import { initDatabase } from './database.js';

// Load environmental variables
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

// Enable CORS and JSON parsing
app.use(cors());
app.use(express.json());

// Serve frontend static assets from public/ folder
app.use(express.static(path.join(__dirname, 'public')));

// Mount API routes
app.use('/api', apiRouter);

// Fallback to SPA index.html for unknown routes
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Initialize DB and start listening
async function startServer() {
  try {
    await initDatabase();
    app.listen(PORT, () => {
      console.log(`==================================================`);
      console.log(`🚀 GCM Petrol Server running at http://localhost:${PORT}`);
      console.log(`📅 Date: ${new Date().toISOString()}`);
      console.log(`📁 Database Path: ${process.env.DB_PATH || path.join(__dirname, 'gcm_petrol.db')}`);
      console.log(`==================================================`);
    });
  } catch (error) {
    console.error('CRITICAL: Server failed to initialize database:', error);
    process.exit(1);
  }
}

startServer();
