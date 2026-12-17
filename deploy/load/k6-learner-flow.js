// Smoke and load test (upgrade 27) of the public learner routes at N virtual users, with k6 (https://k6.io, free).
// Signed-in routes (leaderboard, history) need a session and are not covered here.
// Not run by CI and never against the live site without the owner's go-ahead: point it at a staging copy.
//
//   k6 run -e BASE_URL=https://staging.example.com -e VUS=200 deploy/load/k6-learner-flow.js
//
// Practice routes have their own limit per IP (PRACTICE_RATE_LIMIT_PER_MIN, default 40) and the API has one too
// (API_RATE_LIMIT_PER_MIN, default 120). From one machine, raise both on the staging copy, or many requests are 429.
// Pass lines: p95 under 500 ms, under 1% failed requests (429 counts as failed).
import http from 'k6/http';
import {check, sleep} from 'k6';

const BASE = __ENV.BASE_URL || 'http://127.0.0.1:4100';
const VUS = Number(__ENV.VUS || 100);
export const options = {
  scenarios: {learners: {executor: 'ramping-vus', startVUs: 0, stages: [{duration: '1m', target: VUS}, {duration: '3m', target: VUS}, {duration: '1m', target: 0}]}},
  thresholds: {checks: ['rate>0.99'], http_req_duration: ['p(95)<500'], http_req_failed: ['rate<0.01'], 'http_req_duration{name:score}': ['p(95)<800'], 'http_req_duration{name:turn}': ['p(95)<800']},
};
const json = name => ({headers: {'Content-Type': 'application/json'}, tags: {name}});

export default function () {
  check(http.get(`${BASE}/api/health`), {'health 200': r => r.status === 200});
  const cfg = http.get(`${BASE}/api/platform/config`);
  check(cfg, {'config 200': r => r.status === 200});
  check(http.get(`${BASE}/api/platform/challenge`), {'challenge 200': r => r.status === 200});
  const score = http.post(`${BASE}/api/platform/pronunciation/score`, JSON.stringify({target: 'Could I have a glass of water, please?', transcript: 'could I have a glass of water please'}), json('score'));
  check(score, {'score 200': r => r.status === 200});
  const start = http.post(`${BASE}/api/platform/situations/cafe-order/start`, '{}', json('start'));
  if (check(start, {'scene start 200': r => r.status === 200})) {
    const state = start.json('state');
    check(http.post(`${BASE}/api/platform/situations/cafe-order/turn`, JSON.stringify({state, reply: 'A green tea, please'}), json('turn')), {'scene turn 200': r => r.status === 200});
  }
  sleep(1 + Math.random() * 2);
}
