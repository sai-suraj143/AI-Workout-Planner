import express, { Express, Request, Response, NextFunction } from 'express';
import cors, { type CorsOptions } from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { globalLimiter } from './middleware/rateLimiters';
import authRoutes from './routes/authRoutes';
import profileRoutes from './routes/profileRoutes';
import planRoutes from './routes/planRoutes';
import adaptationRoutes from './routes/adaptationRoutes';
import workoutLogRoutes from './routes/workoutLogRoutes';
import analyticsRoutes from './routes/analyticsRoutes';
import exerciseRoutes from './routes/exerciseRoutes';
import coachingRoutes from './routes/coachingRoutes';
import privacyRoutes from './routes/privacyRoutes';
import { redactPersonalIdentifiers } from './config/privacy';

const clientOrigins = (process.env.CLIENT_URL ?? 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)
  .concat('http://localhost:5173', 'http://localhost:5174');

const corsOptions: CorsOptions = {
  origin: (origin, callback) => {
    if (!origin) {
      callback(null, true);
      return;
    }

    if (clientOrigins.includes(origin)) {
      callback(null, true);
      return;
    }

    callback(new Error(`Origin ${origin} is not allowed by CORS`));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
};

export const app: Express = express();

// Trust the first proxy hop (Render reverse proxy) so req.ip and rate limits reflect client IPs.
app.set('trust proxy', 1);

// Security middleware
app.use(helmet());
app.use(cors(corsOptions));
app.use(express.json());
app.use(cookieParser());

// Rate limiting
app.use(globalLimiter);

// Auth and profile routes
app.use('/api/auth', authRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/plans', planRoutes);
app.use('/api/adaptation', adaptationRoutes);
app.use('/api/workouts', workoutLogRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/exercises', exerciseRoutes);
app.use('/api/coaching', coachingRoutes);
app.use('/api/privacy', privacyRoutes);

// Health check route
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    success: true,
    message: 'AI Workout Planner API is running',
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development',
  });
});

app.use((req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    message: 'Route not found',
  });
});

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(redactPersonalIdentifiers(err.stack ?? err.message));
  res.status(500).json({
    success: false,
    message: 'Internal Server Error',
  });
});

export default app;
