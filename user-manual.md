# User manual

This manual explains **how to install, run and try** the API. It does not repeat the API definition:

- the requirements, data model, business rules and the full list of routes are in [`specification.md`](./specification.md);
- the formal description of every request and response is in [`openapi/spec.yaml`](./openapi/spec.yaml).

---

## Table of contents

1. [Requirements](#1-requirements)
2. [Running the application](#2-running-the-application)
3. [Web interface](#3-web-interface)
4. [Configuration](#4-configuration)
5. [Trying the API](#5-trying-the-api)
6. [Demo accounts](#6-demo-accounts)

---

## 1. Requirements

- Port **3000** must be available (the API). With Docker Compose, port **5432** on localhost must also be free (PostgreSQL).
- One of the following:
  - **Docker** with Docker Compose (recommended, nothing else to install), **or**
  - **Node.js 22+** and **npm**, plus a running **PostgreSQL 17** database.
- To use the web interface (optional): **Node.js 22+**, **npm**, and port **5173** available.

---

## 2. Running the application

| Method                                                    | Best for                    | Database included?         |
| --------------------------------------------------------- | --------------------------- | -------------------------- |
| [A. Docker Compose](#method-a-docker-compose-recommended) | Trying the API quickly      | Yes, with sample data      |
| [B. npm package](#method-b-npm-package)                   | Using the published package | No, you provide PostgreSQL |

### Method A: Docker Compose (recommended)

Docker Compose starts the API **and** a PostgreSQL database. The schema and the sample data (movies, users, reviews, lists and an admin account) are loaded automatically the first time.

1. Get the project and open a terminal in its root folder:

   ```bash
   git clone git@im2ag-gitlab.univ-grenoble-alpes.fr:ngs/2026-2027/team_03/movies-project.git
   cd movies-project
   ```

2. Create a `.env` file from the example:

   ```bash
   cp .env.example .env
   ```

3. Edit `.env` and replace the placeholder values with your own:

   ```text
   POSTGRES_PASSWORD=choose_a_local_db_password
   JWT_SECRET=choose_a_long_random_secret
   JWT_EXPIRES_IN=86400
   ```

   > `DATABASE_URL` in `.env.example` is only used when running outside Docker; Compose builds its own connection string from `POSTGRES_PASSWORD`.
   >
   > To generate a good secret: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

4. Build and start everything:

   ```bash
   docker compose up --build
   ```

5. When the log shows `FilmLog API listening on port 3000`, check that the API is up:

   ```bash
   curl http://localhost:3000/health
   ```

   Expected answer: `{"status":"ok"}`

To stop the application, press `Ctrl+C` then run `docker compose down`.
To also **erase the database** (the sample data is reloaded on the next start), run `docker compose down -v`.

### Method B: npm package

The API is published as an npm package in the GitLab package registry of the project. In this mode **you must provide your own PostgreSQL database**.

1. Create the tables in your database with the `schema.sql` file of the project (and optionally load the sample data with `seed.sql`):

   ```bash
   psql "$DATABASE_URL" -f src/db/schema.sql
   psql "$DATABASE_URL" -f src/db/seed.sql   # optional
   ```

2. Create a new Node.js project:

   ```bash
   mkdir filmlog-test
   cd filmlog-test
   npm init -y
   ```

   and set `"type": "module"` in the generated `package.json`.

3. Create a `.npmrc` file to configure the registry (replace `<YOUR_GITLAB_TOKEN>` with a GitLab personal access token with the `read_api` scope):

   ```text
   @ngs:registry=https://im2ag-gitlab.univ-grenoble-alpes.fr/api/v4/projects/1821/packages/npm/
   //im2ag-gitlab.univ-grenoble-alpes.fr/api/v4/projects/1821/packages/npm/:_authToken=<YOUR_GITLAB_TOKEN>
   ```

4. Install the package:

   ```bash
   npm install @ngs/team_03-movies-project@latest
   ```

5. Create a `.env` file:

   ```text
   DATABASE_URL=postgresql://user:password@localhost:5432/filmlog
   JWT_SECRET=choose_a_long_random_secret
   JWT_EXPIRES_IN=86400
   ```

6. Create the entry point `index.js`:

   ```javascript
   import '@ngs/team_03-movies-project';
   ```

7. Launch the application:

   ```bash
   node --env-file=.env index.js
   ```

---

## 3. Web interface

The `frontend/` folder contains a web interface for the API. It runs separately and needs the API to be running.

1. Start the API with [Method A](#method-a-docker-compose-recommended) and leave that terminal open.

2. In a **second terminal**, from the root of the project:

   ```bash
   cd frontend
   npm install
   npm run dev
   ```

3. Open **http://localhost:5173** in your browser. You can sign in with the accounts listed in [Demo accounts](#6-demo-accounts).

---

## 4. Configuration

All configuration is done through environment variables.

| Variable             | Required            | Default | Description                                            |
| -------------------- | ------------------- | ------- | ------------------------------------------------------ |
| `DATABASE_URL`       | Yes                 | -       | PostgreSQL connection string                           |
| `JWT_SECRET`         | Yes                 | -       | Secret used to sign the access tokens                  |
| `JWT_EXPIRES_IN`     | No                  | `86400` | Token lifetime, in seconds (24 hours)                  |
| `POSTGRES_PASSWORD`  | Docker Compose only | -       | Password of the PostgreSQL container                   |
| `RATE_LIMIT_AUTH`    | No                  | `10`    | Max requests per IP per 15 minutes on `/api/v1/auth/*` |
| `RATE_LIMIT_GENERAL` | No                  | `300`   | Max requests per IP per 15 minutes on the other routes |

---

## 5. Trying the API

Once the server runs, the API answers on `http://localhost:3000`. All routes are under `/api/v1`, except `GET /health`.

With the API you can search the movie catalog, write one review per movie, and build public or private lists of movies. Administrators also manage the catalog. See [`specification.md`](./specification.md) for the full list of routes and [`openapi/spec.yaml`](./openapi/spec.yaml) for their exact format.

The examples below use `curl`

**1. Create an account**

```bash
curl -X POST http://localhost:3000/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{"username": "john", "email": "john@example.com", "password": "my-secret-pass"}'
```

**2. Log in and get a token**

```bash
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"login": "john", "password": "my-secret-pass"}'
```

Answer:

```json
{ "token": "eyJhbGciOi...", "tokenType": "Bearer", "expiresIn": 86400 }
```

Keep the token in a variable. It must be sent in the `Authorization` header of every protected request:

```bash
TOKEN="eyJhbGciOi..."
```

**3. Search for movies** (public, no token needed)

```bash
curl "http://localhost:3000/api/v1/movies?q=spirited&sort=year&order=desc"
```

**4. Review a movie** (here, the movie with id `1`)

```bash
curl -X POST http://localhost:3000/api/v1/movies/1/reviews \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"rating": 4.5, "text": "A masterpiece.", "watchedOn": "2026-11-01"}'
```

**5. Create a list and add the movie to it**

```bash
curl -X POST http://localhost:3000/api/v1/lists \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name": "My favourites", "isPublic": true}'

curl -X PUT http://localhost:3000/api/v1/lists/<LIST_ID>/movies/1 \
  -H "Authorization: Bearer $TOKEN"
```

Replace `<LIST_ID>` with the `id` returned by the previous command.

**6. Try an administrator request** (log in as `admin` first, see [Demo accounts](#6-demo-accounts))

```bash
curl -X POST http://localhost:3000/api/v1/movies \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"title": "Spirited Away", "year": 2001, "genres": ["Animation", "Fantasy"], "director": "Hayao Miyazaki", "synopsis": "A ten-year-old girl takes a job in a bathhouse for spirits."}'
```

---

## 6. Demo accounts

When the database is loaded with `seed.sql` (automatic with Docker Compose), these accounts exist:

| Username                           | Password             | Role  |
| ---------------------------------- | -------------------- | ----- |
| `admin`                            | `filmlog-admin-2026` | admin |
| `alice`, `bruno`, `chloe`, `karim` | `filmlog-demo-2026`  | user  |

You can log in with the username or the email (for example `admin@example.com`)
