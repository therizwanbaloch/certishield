import 'dotenv/config';
import express from 'express';
import { connectDatabase } from '../server/config/database.ts';
import { securityHeaders, verifySameOriginOnMutations } from '../server/middlewares/index.ts';
import { createApiRouter } from '../server/routes/index.ts';

const app = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(securityHeaders);
app.use(
  express.json({
    limit: '2mb',
    verify: (req, _res, buf) => {
      (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
    },
  })
);
app.use('/api', verifySameOriginOnMutations);

app.use('/api', async (_req, _res, next) => {
  await connectDatabase();
  next();
});

app.use('/api', createApiRouter());

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

export default app;
