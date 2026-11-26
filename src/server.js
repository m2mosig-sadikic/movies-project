import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import authRouter from './auth/auth-routes.js';
import userRouter from './users/user-routes.js';
import movieRouter from './movies/movie-routes.js';
import listRouter from './lists/list-routes.js';
import reviewRouter from './reviews/review-routes.js';

export function createApp() {
  const app = express();

  // Security headers
  app.use(helmet());

  // Request logging: method, path, status, duration
  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      console.log(
        `${req.method} ${req.path} ${res.statusCode} ${Date.now() - start}ms`
      );
    });
    next();
  });

  app.use(express.json());

  app.get('/health', (req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  // Rate limiting disabled in test environment
  if (process.env.NODE_ENV !== 'test') {
    // Auth routes: 10 req / 15 min
    app.use(
      '/api/v1/auth',
      rateLimit({
        windowMs: 15 * 60 * 1000,
        max: Number.parseInt(process.env.RATE_LIMIT_AUTH ?? '10'),
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          error: {
            code: 'TOO_MANY_REQUESTS',
            message: 'Too many requests, please try again later.',
          },
        },
      })
    );

    // All other routes: 300 req / 15 min
    app.use(
      rateLimit({
        windowMs: 15 * 60 * 1000,
        max: Number.parseInt(process.env.RATE_LIMIT_GENERAL ?? '300'),
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          error: {
            code: 'TOO_MANY_REQUESTS',
            message: 'Too many requests, please try again later.',
          },
        },
      })
    );
  }

  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/users', userRouter);
  app.use('/api/v1/movies', movieRouter);
  app.use('/api/v1/lists', listRouter);
  app.use('/api/v1/reviews', reviewRouter);

  // Global error handler
  app.use((error, req, res, next) => {
    if (res.headersSent) {
      return next(error);
    }

    console.error(error);

    return res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Unexpected server error.',
      },
    });
  });

  return app;
}

export class Server {
  listen(port = 3000) {
    const app = createApp();

    app.listen(port, () => {
      console.log(`FilmLog API listening on port ${port}`);
    });
  }
}

export default Server;
