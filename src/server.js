import express from 'express';
import authRouter from './auth/auth-routes.js';
import userRouter from './users/user-routes.js';
import movieRouter from './movies/movie-routes.js';
import listRouter from './lists/list-routes.js';
import reviewRouter from './reviews/review-routes.js';

export function createApp() {
  const app = express();

  app.use(express.json());

  app.get('/health', (req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/users', userRouter);
  app.use('/api/v1/movies', movieRouter);
  app.use('/api/v1/lists', listRouter);
  app.use('/api/v1/reviews', reviewRouter);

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
