# Performance Benchmarks — NFR-22

## Methodology

Tool: [autocannon](https://github.com/mcollina/autocannon)  
Conditions: local environment (`docker compose up`), database seeded with sample data  
Command: `npm run bench:all`

- **Connections:** 10 concurrent
- **Duration:** 10 seconds per route

## How to Run Locally

1. Start the stack:

   ```bash
   docker compose up -d
   ```

2. Wait a few seconds for the API to be ready, then run:

   ```bash
   npm run bench:all
   ```

   Or to benchmark only the movies endpoint:

   ```bash
   npm run bench
   ```

## Results

> Machine: ENSIMAG workstation (Node.js v24, Docker)

| Route                          | p50  | p97.5 | p99  | Avg     | Req/s  |
| ------------------------------ | ---- | ----- | ---- | ------- | ------ |
| GET /api/v1/movies             | 4 ms | 6 ms  | 7 ms | 3.64 ms | 2 414  |
| GET /api/v1/movies/:id         | 1 ms | 3 ms  | 4 ms | 1.19 ms | 6 335  |
| GET /api/v1/movies/:id/reviews | 2 ms | 6 ms  | 6 ms | 2.42 ms | 3 433  |
| GET /api/v1/lists              | 0 ms | 2 ms  | 3 ms | 0.18 ms | 13 359 |
| GET /health                    | 0 ms | 2 ms  | 3 ms | 0.22 ms | 13 181 |

## NFR Target

| Metric        | Target   | Measured (worst case) |
| ------------- | -------- | --------------------- |
| Latency p97.5 | < 200 ms | 6 ms (GET /movies)    |

## Notes

- Results reflect a local setup, not a production environment.
- Database and API run in Docker on the same machine; production latency may differ.
- The heaviest route (`GET /movies`) involves a SQL query with computed fields (`averageRating`, `reviewCount`) and remains well within the target.
