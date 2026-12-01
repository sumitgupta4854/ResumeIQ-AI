import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import { env } from './config/env.js';
import { connectDB } from './config/db.js';
import { errorHandler, notFound } from './middleware/error.js';
import authRoutes from './routes/auth.js';
import resumeRoutes from './routes/resumes.js';
import analysisRoutes from './routes/analysis.js';
import jobRoutes from './routes/jobs.js';
import improveRoutes from './routes/improve.js';
import dashboardRoutes from './routes/dashboard.js';
import candidateRoutes from './routes/candidates.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet());

  const allowedOrigins = new Set(
    env.frontendUrl.split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean)
  );
  app.use(cors({
    origin(origin, cb) {
      if (!origin) return cb(null, true);
      const clean = origin.replace(/\/$/, '');
      if (allowedOrigins.has(clean) || /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(clean)) {
        return cb(null, true);
      }
      if (!process.env.VERCEL && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(clean)) {
        return cb(null, true);
      }
      return cb(new Error(`Origin ${origin} not allowed by CORS`));
    },
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Guest-Token'],
    exposedHeaders: ['X-Guest-Token']
  }));
  app.use(express.json({ limit: '2mb' }));
  app.use(morgan('dev'));

  const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: true });
  app.use('/api/', limiter);
  const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 50 });
  app.use('/api/auth/', authLimiter);

  app.get('/', (req, res) => {
    res.json({
      success: true,
      data: {
        service: 'resumeiq-server',
        status: 'ok',
        message: 'ResumeIQ AI API is running. Use the endpoints below.',
        endpoints: ['/api/health', '/ready', '/api/auth', '/api/resumes', '/api/analysis', '/api/jobs', '/api/improve', '/api/dashboard', '/api/candidates']
      }
    });
  });

  app.get('/favicon.ico', (req, res) => res.status(204).end());

  app.get('/health', (req, res) => {
    res.json({ success: true, data: { status: 'ok', service: 'resumeiq-server', time: new Date().toISOString() } });
  });

  app.get('/api/health', (req, res) => {
    res.json({ success: true, data: { status: 'ok', service: 'resumeiq-server', time: new Date().toISOString() } });
  });

  app.get('/ready', async (req, res) => {
    try {
      await connectDB();
      res.json({ ready: true, mongo: 'connected' });
    } catch {
      res.status(503).json({
        ready: false,
        mongo: 'disconnected',
        mongoUriConfigured: Boolean(process.env.MONGODB_URI),
        usingLocalMongoFallback: !process.env.MONGODB_URI || /127\.0\.0\.1|localhost/.test(env.mongoUri),
        usingPlaceholderUri: env.mongoUri.includes('YOUR_USERNAME'),
        message: 'Check the production MONGODB_URI and MongoDB Atlas Network Access allowlist.'
      });
    }
  });

  app.use(['/api/auth', '/api/resumes', '/api/analysis', '/api/jobs', '/api/improve', '/api/dashboard', '/api/candidates'], async (req, res, next) => {
    try {
      await connectDB();
      next();
    } catch (error) {
      error.status = 503;
      error.message = 'Database unavailable. Check the production MONGODB_URI and MongoDB Atlas Network Access allowlist.';
      next(error);
    }
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/resumes', resumeRoutes);
  app.use('/api/analysis', analysisRoutes);
  app.use('/api/jobs', jobRoutes);
  app.use('/api/improve', improveRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/candidates', candidateRoutes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

const app = createApp();

export default app;
