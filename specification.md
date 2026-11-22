# FilmLog: System Specification

## 1. Introduction

### 1.1 Purpose

FilmLog is a REST API, inspired by Letterboxd, for keeping track of watched movies and reviewing them. Users can browse the movie catalog, give ratings, write reviews and group movies into lists.

### 1.2 Scope

In scope: a backend REST API (Node.js), together with its OpenAPI specification, a movie catalog pre-loaded by a seed script, authentication, a test suite, a Docker image and a CI/CD pipeline.
Out of scope: social login (Google/Apple), following other users, activity feeds, likes and comments (see section 9).

### 1.3 Definitions

- **Visitor**: a client that carries no token.
- **User**: a client that is registered and logged in.
- **Admin**: a user holding elevated rights, responsible for managing the catalog.
- **Rating**: a number between 0.5 and 5, in increments of 0.5.

## 2. Actors

| Actor   | Authentication    | Key capabilities                                                                                             |
| ------- | ----------------- | ------------------------------------------------------------------------------------------------------------ |
| Visitor | no token          | Search and browse movies, read reviews and public lists, register, log in                                    |
| User    | JWT, role `user`  | All visitor capabilities, plus manage their own profile, reviews and lists, and read their own private lists |
| Admin   | JWT, role `admin` | All user capabilities, plus create, update and delete movies, and remove any review or list                  |

#### Use Case Diagram

```mermaid
flowchart LR
    Visitor["«actor»<br/>Visitor"]
    User["«actor»<br/>User<br/>(is a Visitor)"]
    Admin["«actor»<br/>Admin<br/>(is a User)"]

    subgraph FilmLog["FilmLog API"]
        UC1(["Register<br/>FR-1"])
        UC2(["Log in<br/>FR-2"])
        UC3(["Browse and search movies<br/>FR-5 to FR-8"])
        UC4(["Read the reviews of a movie or a user<br/>FR-10, FR-13"])
        UC5(["View a user's profile<br/>FR-4"])
        UC6(["Browse public lists<br/>FR-18, FR-20"])
        UC7(["Check the service health<br/>FR-22"])
        UC8(["Manage own account<br/>FR-3"])
        UC9(["Write a review<br/>FR-11"])
        UC10(["Edit or delete own review<br/>FR-12"])
        UC11(["Create, edit or delete own lists<br/>FR-15, FR-16"])
        UC12(["Add or remove movies in own list<br/>FR-17"])
        UC13(["See own private lists<br/>FR-19, FR-20"])
        UC14(["Add, update or delete movies<br/>FR-9"])
        UC15(["Delete any review or list<br/>FR-14, FR-21"])
    end

    Visitor --- UC1 & UC2 & UC3 & UC4 & UC5 & UC6 & UC7
    User --- UC8 & UC9 & UC10 & UC11 & UC12 & UC13
    Admin --- UC14 & UC15
```

Each actor is linked only to the use cases it adds: a User can also do everything a Visitor can, and an Admin everything a User can. The FR numbers refer to section 4.

## 3. Concepts (data model)

### 3.1 User

| Field        | Type     | Details                               |
| ------------ | -------- | ------------------------------------- |
| id           | integer  | auto-generated                        |
| username     | string   | unique, between 3 and 30 characters   |
| email        | string   | unique, valid email format            |
| passwordHash | string   | bcrypt hash, never exposed by the API |
| role         | enum     | `user` (default) or `admin`           |
| createdAt    | datetime |                                       |

### 3.2 Movie

| Field          | Type     | Details                                             |
| -------------- | -------- | --------------------------------------------------- |
| id             | integer  | auto-generated                                      |
| title          | string   | mandatory                                           |
| year           | integer  | year of release                                     |
| genres         | string[] | e.g. `["Crime", "Drama"]`                           |
| director       | string   |                                                     |
| synopsis       | string   |                                                     |
| runtimeMinutes | integer  | optional                                            |
| averageRating  | number   | calculated from reviews, null when no review exists |
| reviewCount    | integer  | calculated                                          |

### 3.3 Review

| Field                | Type     | Details                          |
| -------------------- | -------- | -------------------------------- |
| id                   | integer  | auto-generated                   |
| userId               | integer  | the review's author              |
| movieId              | integer  | the movie being reviewed         |
| rating               | number   | 0.5 to 5 in 0.5 steps, mandatory |
| text                 | string   | optional, up to 5000 characters  |
| watchedOn            | date     | optional                         |
| createdAt, updatedAt | datetime |                                  |

### 3.4 List

| Field                | Type     | Details                         |
| -------------------- | -------- | ------------------------------- |
| id                   | integer  | auto-generated                  |
| ownerId              | integer  |                                 |
| name                 | string   | mandatory, up to 100 characters |
| description          | string   | optional                        |
| isPublic             | boolean  | default `false`                 |
| movies               | Movie[]  | in insertion order              |
| createdAt, updatedAt | datetime |                                 |

### 3.5 Relations

- A user writes many reviews and owns many lists.
- A movie collects many reviews.
- A list holds many movies, and a single movie may appear in many lists (many-to-many).
- A user may review any given movie at most once.

#### Class Diagram

```mermaid
classDiagram
    direction LR

    class User {
        +id: Integer
        +username: String
        +email: String
        +passwordHash: String
        +role: Enum~user|admin~
        +createdAt: DateTime
    }

    class Movie {
        +id: Integer
        +title: String
        +year: Integer
        +genres: String[]
        +director: String
        +synopsis: String
        +runtimeMinutes: Integer
        +averageRating: Float
        +reviewCount: Integer
    }

    class Review {
        +id: Integer
        +userId: Integer
        +movieId: Integer
        +rating: Numeric
        +text: String
        +watchedOn: Date
        +createdAt: DateTime
        +updatedAt: DateTime
    }

    class List {
        +id: Integer
        +ownerId: Integer
        +name: String
        +description: String
        +isPublic: Boolean
        +createdAt: DateTime
        +updatedAt: DateTime
    }

    class ListMovie {
        +listId: Integer
        +movieId: Integer
        +addedAt: DateTime
    }

    User "1" --> "0..*" Review : writes
    User "1" --> "0..*" List : owns
    Movie "1" --> "0..*" Review : receives
    List "1" --> "0..*" ListMovie : contains
    Movie "1" --> "0..*" ListMovie : referenced by
```

## 4. Functional requirements

### 4.1 Authentication

- **FR-1** A visitor can create an account with a username, an email address and a password.
- **FR-2** A registered user can log in using email/username and a password, and gets back a JWT along with its type and its lifetime, given in seconds.
- **FR-3** A logged-in user can view, change and delete their own account.
- **FR-4** Anyone can consult a user's public profile (nothing more than username and creation date).

### 4.2 Movies

- **FR-5** Anyone can page through the list of movies.
- **FR-6** Anyone can look for movies by title (`q`) and narrow the results by `genre`, `year` and minimum average rating (`minRating`).
- **FR-7** Anyone can order movies by `title`, `year` or `averageRating`, either ascending or descending.
- **FR-8** Anyone can fetch a single movie with its average rating and review count included.
- **FR-9** An admin can add new movies, fully update existing ones and delete any of them. Deleting a movie also removes its reviews and takes it out of every list.

### 4.3 Reviews

- **FR-10** Anyone can browse the reviews of a movie (paginated, newest first).
- **FR-11** A user can write a review for a movie (rating is mandatory, text and watched date may be left out).
- **FR-12** A user can change or remove their own review.
- **FR-13** Anyone can browse the reviews a given user has written.
- **FR-14** An admin can remove any review.

### 4.4 Lists

- **FR-15** A user can set up a list (name, description, visibility).
- **FR-16** A user can change or remove their own lists.
- **FR-17** A user can put a movie into, and take a movie out of, their own list.
- **FR-18** Anyone can read public lists and page through them.
- **FR-19** A user can read their own private lists; no one else can.
- **FR-20** Anyone can browse a given user's public lists. In that same view, a user also gets their own private lists.
- **FR-21** An admin can remove any list.

### 4.5 Operations

- **FR-22** `GET /health` exposes the status of the service without requiring authentication.

## 5. Business rules

- **BR-1** A single review per user per movie; a second attempt is rejected with `409 Conflict`.
- **BR-2** A review may be modified only by its author, and a list only by its owner; anyone else receives `403 Forbidden`.
- **BR-3** A private list requested by anyone other than its owner comes back as `404 Not Found`, which keeps its existence hidden.
- **BR-4** Usernames and emails cannot be duplicated (a duplicate yields `409 Conflict`).
- **BR-5** Adding a movie that the list already contains triggers `409 Conflict`.
- **BR-6** `averageRating` is the mean rating across all of a movie's reviews, rounded to 2 decimal places.
- **BR-7** Passwords must be 8 to 72 characters long.
- **BR-8** Changing the password calls for the current password: when it is missing the response is `400`, and when it is wrong the response is `401`.

## 6. Non-functional requirements

### 6.1 Security

- **NFR-1 Authentication**: JWT signed with HS256 and sent as `Authorization: Bearer <token>`. The token expires (after 24 hours by default), and the expiry can be configured through an environment variable. The signing secret is read from the `JWT_SECRET` environment variable and never gets committed.
- **NFR-2 Password storage**: passwords are hashed with bcrypt, and the hashes never show up in responses.
- **NFR-3 Authorization**: role checks (`visitor`, `user`, `admin`) and ownership checks are imposed server-side on each protected route.
- **NFR-4 Input validation**: request bodies, path parameters and query parameters are all validated, and invalid input yields `400`. Any field the API does not define is rejected.
- **NFR-5 Rate limiting**: every route is rate-limited per IP address. Crossing a limit results in `429`, and the limits themselves are configurable through environment variables.

  | Routes                            | Time window | Request limit |
  | --------------------------------- | ----------- | ------------- |
  | Authentication routes (`/auth/*`) | 15 minutes  | 10            |
  | All remaining routes              | 15 minutes  | 300           |

- **NFR-6 Headers**: security headers are applied with `helmet`.
- **NFR-7 Admin accounts**: the public API provides no way to create admins. The seed script creates the first one.

### 6.2 Database

- **NFR-8 Indexes**: the database puts indexes on every column that serves search, filtering or joins, and adds a unique index on `reviews(userId, movieId)`.

### 6.3 API design

- **NFR-9 Style**: REST over JSON, resources named with plural nouns, and the standard HTTP verbs and status codes.
- **NFR-10 Pagination**: the query parameters `page` (default 1) and `limit` (default 20, maximum 100). Paginated responses take the shape `{ "data": [...], "page": 1, "limit": 20, "total": 134 }`.
- **NFR-11 Error format**: every error responds with `{ "error": { "code": "REVIEW_ALREADY_EXISTS", "message": "..." } }` and the applicable HTTP status. Unexpected failures produce `500` with the code `INTERNAL_ERROR`.
- **NFR-12 Versioning**: every route carries the `/api/v1` prefix, apart from `/health`.
- **NFR-13 Consistency**: the server provides the routes declared in `openapi/openapi.yaml`, and known gaps are tracked in `docs/TECHNICAL_DEBT.md`.

### 6.4 Quality and maintainability

- **NFR-14 Testing**: unit and integration tests relying on Mocha and Supertest, with c8 measuring code coverage. The pipeline produces the code coverage reports.
- **NFR-15 Mutation testing**: Stryker is used to carry out the mutation testing.
- **NFR-16 Static analysis**: ESLint runs on each merge request, and SonarQube analysis reports are produced by the pipeline.
- **NFR-17 Conventions**: commit messages follow Conventional Commits, branching follows Gitflow (`main`, `develop`, `feature/*`), and versioning is semantic, tagged in Git.

### 6.5 Deployment and operations

- **NFR-18 Packaging**: a Docker image pushed to the GitLab container registry, plus the application packaged as a Node.js package.
- **NFR-19 Configuration**: all configuration happens through environment variables (`PORT`, `DATABASE_URL`, `JWT_SECRET`).
- **NFR-20 Local setup**: `docker compose up` brings up the API and PostgreSQL, with sample data already loaded.
- **NFR-21 Monitoring**: each request is logged (method, path, status, duration), and `GET /health` surfaces the service status.
- **NFR-22 Performance**: under 10 concurrent connections, the p97.5 latency of all public read endpoints must remain below 200 ms, measured locally with autocannon (`npm run bench:all`). See [docs/performance.md](docs/performance.md) for the full results.

## 7. Technology choices

| Concern   | Choice                        | Rationale                                              |
| --------- | ----------------------------- | ------------------------------------------------------ |
| Runtime   | Node.js 22                    | required by the course                                 |
| Framework | Express                       | straightforward, widely known, and offers full control |
| Database  | PostgreSQL                    | relational data, and simple to run in Docker and CI    |
| Auth      | JWT + bcrypt                  | stateless, and simple to document and test             |
| Tests     | Mocha, Supertest, c8, Stryker | tests, coverage and mutation analysis                  |
| Quality   | ESLint, SonarQube             | required by the course                                 |
| CI/CD     | GitLab CI                     | required by the course                                 |

## 8. API overview

Every route sits under `/api/v1` apart from `/health`.

| Method | Path                         | Access          | Description                            | Success | Error cases                                       |
| ------ | ---------------------------- | --------------- | -------------------------------------- | ------- | ------------------------------------------------- |
| GET    | /health                      | public          | status of the service                  | 200     | -                                                 |
| POST   | /auth/register               | public          | register a new account                 | 201     | 400, 409 username or email already in use         |
| POST   | /auth/login                  | public          | obtain a JWT                           | 200     | 400, 401 invalid credentials                      |
| GET    | /users/me                    | user            | the caller's profile                   | 200     | 401                                               |
| PATCH  | /users/me                    | user            | modify the caller's profile            | 200     | 400, 401, 409 username or email already in use    |
| DELETE | /users/me                    | user            | remove the caller's account            | 204     | 400 password not provided, 401 incorrect password |
| GET    | /users/{id}                  | public          | a user's public profile                | 200     | 404                                               |
| GET    | /users/{id}/reviews          | public          | reviews written by a user              | 200     | 404                                               |
| GET    | /users/{id}/lists            | public          | a user's public lists                  | 200     | 404                                               |
| GET    | /movies                      | public          | browse, search, filter, sort           | 200     | 400 invalid parameters                            |
| POST   | /movies                      | admin           | add a new movie                        | 201     | 400, 401, 403                                     |
| GET    | /movies/{id}                 | public          | a single movie                         | 200     | 404                                               |
| PUT    | /movies/{id}                 | admin           | modify a movie                         | 200     | 400, 401, 403, 404                                |
| DELETE | /movies/{id}                 | admin           | remove a movie                         | 204     | 401, 403, 404                                     |
| GET    | /movies/{id}/reviews         | public          | a movie's reviews                      | 200     | 404                                               |
| POST   | /movies/{id}/reviews         | user            | create a review                        | 201     | 400, 401, 404, 409 review already exists          |
| GET    | /reviews/{id}                | public          | a single review                        | 200     | 404                                               |
| PATCH  | /reviews/{id}                | owner           | modify a review                        | 200     | 400, 401, 403, 404                                |
| DELETE | /reviews/{id}                | owner or admin  | remove a review                        | 204     | 401, 403, 404                                     |
| GET    | /lists                       | public          | explore public lists                   | 200     | 400 invalid parameters                            |
| POST   | /lists                       | user            | set up a list                          | 201     | 400, 401                                          |
| GET    | /lists/{id}                  | public or owner | a single list together with its movies | 200     | 404                                               |
| PATCH  | /lists/{id}                  | owner           | modify a list                          | 200     | 401, 403, 404                                     |
| DELETE | /lists/{id}                  | owner or admin  | remove a list                          | 204     | 401, 403, 404                                     |
| PUT    | /lists/{id}/movies/{movieId} | owner           | put a movie into a list                | 201     | 401, 403, 404, 409 movie already on the list      |
| DELETE | /lists/{id}/movies/{movieId} | owner           | take a movie out of a list             | 204     | 401, 403, 404                                     |

## 9. Future extensions

- Following users and an activity feed
- Likes and comments on reviews
- A watchlist built as a special kind of list
- Login through OAuth 2.0 / OpenID Connect (Google, Apple)
- Refreshing and revoking tokens
- Pulling catalog data in from an external source such as TMDB
- Support for HTTP/2

## 10. Assumptions and open points

- A seed script loads a set of sample movies into the catalog, together with the first admin account.
- When a user is deleted, their reviews and lists go too.
