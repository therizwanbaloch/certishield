import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

let memoryServer: MongoMemoryServer | null = null;
let connectionMode: 'external' | 'embedded' | 'disconnected' = 'disconnected';
let lastDbError = '';
let connectPromise: Promise<void> | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleRetryIfExternal(): void {
  const externalUri = process.env.MONGODB_URI?.trim();
  if (!externalUri || retryTimer) {
    return;
  }
  retryTimer = setTimeout(() => {
    retryTimer = null;
    if (mongoose.connection.readyState !== 1) {
      void connectDatabase();
    }
  }, 15000);
}

export async function connectDatabase(): Promise<void> {
  if (mongoose.connection.readyState === 1) {
    return;
  }
  if (connectPromise) {
    return connectPromise;
  }

  connectPromise = (async () => {
    const externalUri = process.env.MONGODB_URI?.trim();

    try {
      if (externalUri) {
        await mongoose.connect(externalUri, {
          serverSelectionTimeoutMS: 8000,
        });
        connectionMode = 'external';
        lastDbError = '';
        if (retryTimer) {
          clearTimeout(retryTimer);
          retryTimer = null;
        }
        console.log('[CertiShield DB] Connected to external MongoDB.');
        return;
      }

      memoryServer = await MongoMemoryServer.create({
        instance: {
          dbName: 'certishield',
        },
      });
      const memUri = memoryServer.getUri();
      await mongoose.connect(memUri);
      connectionMode = 'embedded';
      lastDbError = '';
      console.log('[CertiShield DB] Connected to embedded MongoDB instance.');
    } catch (err) {
      connectionMode = 'disconnected';
      lastDbError = err instanceof Error ? err.message : 'Database connection error';
      console.error('[CertiShield DB] Connection failed:', lastDbError);
      scheduleRetryIfExternal();
    } finally {
      connectPromise = null;
    }
  })();

  return connectPromise;
}

export function isDatabaseConnected(): boolean {
  return mongoose.connection.readyState === 1;
}

export function getDatabaseStatus(): {
  connected: boolean;
  mode: 'external' | 'embedded' | 'disconnected';
  error: string;
} {
  return {
    connected: mongoose.connection.readyState === 1,
    mode: connectionMode,
    error: lastDbError,
  };
}

export async function disconnectDatabase(): Promise<void> {
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
  connectionMode = 'disconnected';
}
