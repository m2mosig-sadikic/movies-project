import autocannon from 'autocannon';

const BASE = 'http://localhost:3000';

const routes = [
  { title: 'GET /api/v1/movies', url: `${BASE}/api/v1/movies` },
  { title: 'GET /api/v1/movies/:id', url: `${BASE}/api/v1/movies/1` },
  {
    title: 'GET /api/v1/movies/1/reviews',
    url: `${BASE}/api/v1/movies/1/reviews`,
  },
  { title: 'GET /api/v1/lists', url: `${BASE}/api/v1/lists` },
  { title: 'GET /health', url: `${BASE}/health` },
];

for (const route of routes) {
  const result = await new Promise((resolve) =>
    autocannon({ url: route.url, connections: 10, duration: 10 }, (_, res) =>
      resolve(res)
    )
  );
  console.log(`\n=== ${route.title} ===`);
  console.log(`  p50:   ${result.latency.p50} ms`);
  console.log(`  p97.5: ${result.latency.p97_5} ms`);
  console.log(`  p99:   ${result.latency.p99} ms`);
  console.log(`  avg:   ${result.latency.average} ms`);
  console.log(`  req/s: ${result.requests.average}`);
}
