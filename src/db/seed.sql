-- Sample data for local development (NFR-20), loaded by docker compose
-- right after schema.sql. It creates the first admin (NFR-7), four users,
-- twelve movies, their reviews and four lists. Running it a second time
-- adds nothing.
--
-- Demo accounts (log in with the username or the email):
--   admin                          password: filmlog-admin-2026 (role admin)
--   alice, bruno, chloe, karim     password: filmlog-demo-2026
-- Change the admin password before using this database anywhere else.

SET client_encoding = 'UTF8';

BEGIN;

-- Users. The hashes are bcrypt with 12 rounds, as in src/auth/password.js.
INSERT INTO users (username, email, password_hash, role)
VALUES
  ('admin', 'admin@example.com',
   '$2b$12$WN3D14K/m/sbxuKnRnNnAuYXd9B93nkCsuj4DJuQv.N9p/eiOI/i6', 'admin'),
  ('alice', 'alice@example.com',
   '$2b$12$8x8RUmGRvjUjzK0SADqnDOb2ByO/WCJmup0zjl655s2FLZuztpDvq', 'user'),
  ('bruno', 'bruno@example.com',
   '$2b$12$24QwGGvHc6tYkPAnn0i7i.o2vFAh8Pxx/N0NkvQciIdD//AAXAMXu', 'user'),
  ('chloe', 'chloe@example.com',
   '$2b$12$CK6.Hz4Kybvx/K.wR2Nf0eMiNNFvkwxvvIjv88LgrSEt/e88UXU/6', 'user'),
  ('karim', 'karim@example.com',
   '$2b$12$zwfCGOLdK17CJNXj8wf/ZeuiTITMbgeVkUafmuSEpbYANK5qH1vJ2', 'user')
ON CONFLICT DO NOTHING;

-- Movies. A movie is skipped when one with the same title and year exists.
INSERT INTO movies (title, year, genres, director, synopsis, runtime_minutes)
SELECT v.title, v.year, v.genres, v.director, v.synopsis, v.runtime_minutes
FROM (
  VALUES
    ('The Shawshank Redemption', 1994, ARRAY['Drama'], 'Frank Darabont',
     'A banker serving a life sentence for a crime he says he did not commit finds friendship and patience inside Shawshank prison.',
     142),
    ('Spirited Away', 2001, ARRAY['Animation', 'Fantasy'], 'Hayao Miyazaki',
     'A ten-year-old girl takes a job in a bathhouse for spirits to free her parents, who have been turned into pigs.',
     125),
    ('Parasite', 2019, ARRAY['Thriller', 'Drama'], 'Bong Joon-ho',
     'A poor family slips, one member at a time, into the service of a wealthy household, until a hidden secret upsets the arrangement.',
     132),
    ('Amélie', 2001, ARRAY['Comedy', 'Romance'], 'Jean-Pierre Jeunet',
     'A shy Parisian waitress quietly improves the lives of the people around her while avoiding her own chance at love.',
     122),
    ('Inception', 2010, ARRAY['Science Fiction', 'Action'], 'Christopher Nolan',
     'A thief who steals secrets from dreams is offered a way home if he can plant an idea in a target''s mind instead.',
     148),
    ('The Godfather', 1972, ARRAY['Crime', 'Drama'], 'Francis Ford Coppola',
     'The youngest son of a New York crime family, who wanted no part of its business, ends up at its head.',
     175),
    ('Pulp Fiction', 1994, ARRAY['Crime'], 'Quentin Tarantino',
     'Two hitmen, a boxer, a gangster''s wife and a pair of robbers cross paths in Los Angeles, in stories told out of order.',
     154),
    ('Whiplash', 2014, ARRAY['Drama', 'Music'], 'Damien Chazelle',
     'A young jazz drummer pushes himself to the edge under a conductor who believes that cruelty makes greatness.',
     106),
    ('Mad Max: Fury Road', 2015, ARRAY['Action'], 'George Miller',
     'In a desert wasteland, a drifter and a rebel commander flee a tyrant across the sand in an armoured war rig.',
     120),
    ('The Intouchables', 2011, ARRAY['Comedy', 'Drama'], 'Olivier Nakache, Éric Toledano',
     'A wealthy man paralysed after an accident hires a young man from the suburbs as his carer, and an unlikely friendship begins.',
     112),
    ('Get Out', 2017, ARRAY['Horror', 'Thriller'], 'Jordan Peele',
     'A young Black man''s weekend at his white girlfriend''s family estate turns from awkward to terrifying.',
     104),
    ('La La Land', 2016, ARRAY['Musical', 'Romance'], 'Damien Chazelle',
     'A jazz pianist and an aspiring actress fall in love in Los Angeles while chasing dreams that pull them apart.',
     128)
) AS v (title, year, genres, director, synopsis, runtime_minutes)
WHERE NOT EXISTS (
  SELECT 1 FROM movies m WHERE m.title = v.title AND m.year = v.year
);

-- Reviews, found by username and movie title. Get Out is left without
-- reviews, so its averageRating stays null. days_ago spreads the reviews
-- over time, so that "newest first" can be seen.
INSERT INTO reviews
  (user_id, movie_id, rating, text, watched_on, created_at, updated_at)
SELECT
  u.id,
  m.id,
  v.rating,
  v.text,
  v.watched_on::DATE,
  NOW() - v.days_ago * INTERVAL '1 day',
  NOW() - v.days_ago * INTERVAL '1 day'
FROM (
  VALUES
    ('alice', 'The Shawshank Redemption', 5.0,
     'The ending earns every minute that comes before it.', '2026-01-12', 60),
    ('alice', 'Spirited Away', 4.5,
     'Every frame is full of small, strange details.', '2026-02-03', 52),
    ('alice', 'Parasite', 4.5, NULL, '2026-03-21', 40),
    ('alice', 'Inception', 4.0,
     'Clever and loud, a little long in the middle.', NULL, 21),
    ('alice', 'La La Land', 3.5, NULL, NULL, 5),
    ('bruno', 'The Shawshank Redemption', 4.5, NULL, '2025-12-28', 58),
    ('bruno', 'The Godfather', 5.0,
     'Slow, patient and perfectly acted.', '2026-01-30', 45),
    ('bruno', 'Pulp Fiction', 4.0,
     'The dialogue alone is worth it.', '2026-02-14', 33),
    ('bruno', 'Mad Max: Fury Road', 4.5,
     'Two hours of chase that never feel repetitive.', NULL, 12),
    ('bruno', 'Whiplash', 4.0, NULL, '2026-04-02', 8),
    ('chloe', 'Amélie', 5.0,
     'Warm, funny and very Parisian.', '2026-02-20', 50),
    ('chloe', 'Spirited Away', 5.0, NULL, '2026-03-01', 37),
    ('chloe', 'The Intouchables', 4.0,
     'Funny without ever mocking its characters.', '2026-03-15', 26),
    ('chloe', 'La La Land', 4.5,
     'The last ten minutes stayed with me for days.', NULL, 14),
    ('chloe', 'Parasite', 4.0, NULL, NULL, 3),
    ('karim', 'Inception', 4.5,
     'Better on a second viewing.', '2026-01-05', 55),
    ('karim', 'Mad Max: Fury Road', 3.5, NULL, NULL, 30),
    ('karim', 'Whiplash', 5.0,
     'The final drum solo is unforgettable.', '2026-02-27', 18),
    ('karim', 'The Godfather', 4.5, NULL, '2026-03-08', 9),
    ('karim', 'Pulp Fiction', 3.0,
     'Brilliant scenes, but the structure lost me.', NULL, 1)
) AS v (username, title, rating, text, watched_on, days_ago)
JOIN users u ON u.username = v.username
JOIN movies m ON m.title = v.title
ON CONFLICT (user_id, movie_id) DO NOTHING;

-- Lists. A list is skipped when its owner already has one with that name.
-- "To watch again" is private, so only alice sees it (FR-19, BR-3).
INSERT INTO lists (owner_id, name, description, is_public)
SELECT u.id, v.name, v.description, v.is_public
FROM (
  VALUES
    ('alice', 'Animated favourites',
     'For anyone who still thinks animation is only for children.', TRUE),
    ('alice', 'To watch again', NULL, FALSE),
    ('bruno', 'Crime classics', 'Families, hitmen and long dinners.', TRUE),
    ('chloe', 'Feel-good evenings', 'For a quiet Sunday night.', TRUE)
) AS v (username, name, description, is_public)
JOIN users u ON u.username = v.username
WHERE NOT EXISTS (
  SELECT 1 FROM lists l WHERE l.owner_id = u.id AND l.name = v.name
);

-- The movies of each list, found by owner, list name and movie title.
INSERT INTO list_movies (list_id, movie_id)
SELECT l.id, m.id
FROM (
  VALUES
    ('alice', 'Animated favourites', 'Spirited Away'),
    ('alice', 'To watch again', 'Inception'),
    ('alice', 'To watch again', 'Parasite'),
    ('bruno', 'Crime classics', 'The Godfather'),
    ('bruno', 'Crime classics', 'Pulp Fiction'),
    ('chloe', 'Feel-good evenings', 'Amélie'),
    ('chloe', 'Feel-good evenings', 'The Intouchables'),
    ('chloe', 'Feel-good evenings', 'La La Land')
) AS v (username, list_name, title)
JOIN users u ON u.username = v.username
JOIN lists l ON l.owner_id = u.id AND l.name = v.list_name
JOIN movies m ON m.title = v.title
ON CONFLICT DO NOTHING;

COMMIT;
