CREATE TABLE IF NOT EXISTS users (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  username VARCHAR(30) NOT NULL UNIQUE,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role VARCHAR(10) NOT NULL DEFAULT 'user'
    CHECK (role IN ('user', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (CHAR_LENGTH(username) >= 3)
);

-- Movie catalog, managed by admins.
-- averageRating and reviewCount are computed from the reviews table.
CREATE TABLE IF NOT EXISTS movies (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title TEXT NOT NULL,
  year INTEGER NOT NULL CHECK (year >= 1888),
  genres TEXT[] NOT NULL DEFAULT '{}',
  director TEXT NOT NULL,
  synopsis TEXT NOT NULL,
  runtime_minutes INTEGER CHECK (runtime_minutes >= 1)
);

-- One review per user per movie.
-- averageRating on a movie is computed from this table.
CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  movie_id INTEGER NOT NULL REFERENCES movies (id) ON DELETE CASCADE,
  -- From 0.5 to 5, in 0.5 steps, as in the ReviewInput schema.
  rating NUMERIC(2, 1) NOT NULL
    CHECK (rating >= 0.5 AND rating <= 5.0 AND MOD(rating, 0.5) = 0),
  text TEXT CHECK (CHAR_LENGTH(text) <= 5000),
  watched_on DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, movie_id)
);

-- Lists owned by users
CREATE TABLE IF NOT EXISTS lists (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name VARCHAR(100) NOT NULL,
  description TEXT,
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Many-to-many relationship between lists and movies
CREATE TABLE IF NOT EXISTS list_movies (
  list_id INTEGER NOT NULL REFERENCES lists (id) ON DELETE CASCADE,
  movie_id INTEGER NOT NULL REFERENCES movies (id) ON DELETE CASCADE,
  added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (list_id, movie_id)
);


-- Indexes for search, filtering and joins.
CREATE INDEX IF NOT EXISTS idx_movies_title ON movies (title);
CREATE INDEX IF NOT EXISTS idx_movies_year ON movies (year);
CREATE INDEX IF NOT EXISTS idx_reviews_movie_id ON reviews (movie_id);
CREATE INDEX IF NOT EXISTS idx_reviews_user_id ON reviews (user_id);
CREATE INDEX IF NOT EXISTS idx_lists_owner_id ON lists (owner_id);
CREATE INDEX IF NOT EXISTS idx_list_movies_movie_id ON list_movies (movie_id);