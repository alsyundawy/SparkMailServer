/* global __ENV */
// SparkMailServer Control Plane & JMAP Load Baseline (`k6`)
// Usage: k6 run tests/load/k6_baseline.js -e BASE_URL=https://127.0.0.1:2083
import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  stages: [
    { duration: "15s", target: 20 },
    { duration: "30s", target: 100 },
    { duration: "15s", target: 0 },
  ],
  thresholds: {
    http_req_duration: ["p(95)<150"],
    http_req_failed: ["rate<0.01"],
  },
};

const BASE_URL = __ENV.BASE_URL || "http://127.0.0.1:2083";

export default function () {
  const res = http.get(`${BASE_URL}/healthz`);
  check(res, {
    "healthz status 200": (r) => r.status === 200,
  });
  sleep(0.2);
}
