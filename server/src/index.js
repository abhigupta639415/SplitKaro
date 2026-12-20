import 'dotenv/config';
import { createApp } from './app.js';
import { createMemoryStore } from './store/memoryStore.js';
import { createMongoStore } from './store/mongoStore.js';

const PORT = Number(process.env.PORT) || 5000;
const { MONGODB_URI, MONGODB_USER, MONGODB_PASSWORD, CORS_ORIGINS = '', TRUST_PROXY } = process.env;

let store;
if (MONGODB_URI) {
  store = await createMongoStore(MONGODB_URI, { username: MONGODB_USER, password: MONGODB_PASSWORD });
  console.log('✓ Connected to MongoDB');
} else {
  store = createMemoryStore();
  console.warn('⚠ MONGODB_URI is not set — using an in-memory store. Shared groups are lost on restart.');
}

const app = createApp({
  store,
  corsOrigins: CORS_ORIGINS.split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  trustProxy: TRUST_PROXY ? Number(TRUST_PROXY) || TRUST_PROXY : false,
});

const server = app.listen(PORT, () => {
  console.log(`✓ SplitKaro API listening on http://localhost:${PORT}`);
});

async function shutdown(signal) {
  console.log(`${signal} received, shutting down…`);
  server.close();
  await store.close();
  process.exit(0);
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
