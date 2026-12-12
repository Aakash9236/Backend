const http = require('http');

/**
 * Phase 13: Production Readiness Concurrent Load & Latency Benchmark Probe
 * Executes concurrent requests against /api/v1/health and /api/v1/services/categories
 */
const BASE_URL = process.env.LOAD_TEST_URL || 'http://127.0.0.1:5000';
const CONCURRENCY = Number(process.env.CONCURRENCY || 50);
const TOTAL_REQUESTS = Number(process.env.TOTAL_REQUESTS || 200);

function sendRequest(path) {
  return new Promise((resolve) => {
    const start = process.hrtime.bigint();
    const req = http.get(`${BASE_URL}${path}`, (res) => {
      res.resume();
      res.on('end', () => {
        const ms = Number(process.hrtime.bigint() - start) / 1e6;
        resolve({ status: res.statusCode, ms, ok: res.statusCode >= 200 && res.statusCode < 400 });
      });
    });
    req.on('error', (err) => {
      const ms = Number(process.hrtime.bigint() - start) / 1e6;
      resolve({ status: 0, ms, ok: false, error: err.message });
    });
  });
}

async function run() {
  console.log(`Starting load probe against ${BASE_URL} (${TOTAL_REQUESTS} reqs, concurrency=${CONCURRENCY})`);
  const results = [];
  let index = 0;

  async function worker() {
    while (index < TOTAL_REQUESTS) {
      const myIdx = index++;
      const path = myIdx % 2 === 0 ? '/api/v1/health' : '/api/v1/services/categories';
      results.push(await sendRequest(path));
    }
  }

  const startAll = Date.now();
  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  const totalTimeMs = Date.now() - startAll;

  const latencies = results.map((r) => r.ms).sort((a, b) => a - b);
  const passed = results.filter((r) => r.ok).length;
  const p95 = latencies[Math.floor(latencies.length * 0.95)] || 0;
  const avg = latencies.reduce((a, b) => a + b, 0) / (latencies.length || 1);

  console.log(JSON.stringify({
    totalRequests: TOTAL_REQUESTS,
    passed,
    failed: TOTAL_REQUESTS - passed,
    totalDurationMs: totalTimeMs,
    avgLatencyMs: Math.round(avg * 100) / 100,
    p95LatencyMs: Math.round(p95 * 100) / 100,
  }, null, 2));

  if (passed !== TOTAL_REQUESTS) process.exit(1);
}

run();
