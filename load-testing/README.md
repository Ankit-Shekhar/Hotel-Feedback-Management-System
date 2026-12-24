# Additional API test setup

The original `hotels-load-test.js`, `.env.tests`, and historical results are preserved. These tests run only when invoked manually. No script deletes records.

## Target and database safeguards

All k6 scripts require `TEST_ENV=local` or `TEST_ENV=staging` and an explicit `BASE_URL`.

- Local API tests accept only HTTP loopback hosts.
- Staging API tests require HTTPS, `ALLOW_STAGING_TESTS=YES`, and an exact hostname present in `STAGING_HOST_ALLOWLIST` (comma-separated hostnames; no wildcards or URLs).
- The known production app hosts and all `*.vercel.app` hosts are rejected.
- Database-writing Node tests require `ALLOW_MUTATING_TESTS=YES` and `TEST_DATABASE_CONFIRMATION=DEDICATED_TEST_DATABASE`.
- Staging database writes also require `ALLOW_STAGING_MUTATIONS=YES` and exact MongoDB host membership in `STAGING_DATABASE_HOST_ALLOWLIST`.
- Node payment tests accept only the exact database name `hotel_feedback_loadtest`, supplied both as `PAYMENT_TEST_DATABASE_NAME` and in the URI path. Local MongoDB must be loopback; staging MongoDB must match the explicit host allowlist. A replica set is required.
- API mutation tests require `APP_DATABASE_ENV=test`, a nonproduction `NODE_ENV`, `API_TEST_DATABASE_NAME=hotel_feedback_loadtest`, and a verified `API_TEST_DATABASE_HOST`. Their setup makes a read-only `/api/health` request and checks the live backend's `X-Test-Database-Name` and `X-Test-Database-Host` headers before starting any mutation.
- API-mutating k6 tests are local-only. Backend test mode rejects remote MongoDB URLs, including staging/production clusters.
- No test removes records. Node integration tests write uniquely keyed payment fixtures and retain them.

The backend uses `hotelFeedbackManagementSystem` when `APP_DATABASE_ENV` is absent or `production`. It selects `hotel_feedback_loadtest` only for `APP_DATABASE_ENV=test` and rejects that setting when `NODE_ENV=production`. It does not accept an arbitrary database-name environment variable. In test mode, the app blocks requests unless its live Mongoose connection reports the exact test database and adds the actual database name and host to diagnostic response headers. The k6 mutation setup checks those values before it can write.

## Feedback

`feedback/feedback-validation.js` sends a small batch of invalid requests and checks the HTTP 400 error response. It does not write feedback because the cases should fail in validation before hotel lookup. It includes wrong-type contact/name/hotel ID cases that expose a backend validator defect.

`feedback/feedback-write.js` is limited to one VU and 1–10 requests, with a unique synthetic contact for each request. It validates HTTP 201 and the returned review ID and hotel ID. It is currently blocked by the API database safeguard above.

```powershell
$env:TEST_ENV = 'local'
$env:BASE_URL = 'http://127.0.0.1:8000'
$env:FEEDBACK_TEST_HOTEL_ID = '<dedicated test hotel ObjectId>'
k6 run load-testing/feedback/feedback-validation.js
```

To enable feedback writes locally, start the backend with `NODE_ENV=development`, `APP_DATABASE_ENV=test`, and `MONGODB_URL=mongodb://127.0.0.1:27017` (the backend appends the fixed test database name). In the k6 shell set `TEST_ENV=local`, `BASE_URL=http://127.0.0.1:8000`, `APP_DATABASE_ENV=test`, `NODE_ENV=development`, `API_TEST_DATABASE_NAME=hotel_feedback_loadtest`, `API_TEST_DATABASE_HOST=127.0.0.1`, `ALLOW_MUTATING_TESTS=YES`, and `TEST_DATABASE_CONFIRMATION=DEDICATED_TEST_DATABASE`. `FEEDBACK_ITERATIONS` optionally selects 1 through 10 requests. The live health preflight must report the selected database and host before feedback is posted.

## Login rate limiter

`rate-limit/login-rate-limit.js` sends exactly 101 sequential requests to only `POST /api/managers/login`. It checks each first-100 response is the manager login validation error, `X-RateLimit-Limit` is 100, `X-RateLimit-Remaining` counts down from 99 to 0, and `X-RateLimit-Reset` is parseable. Request 101 must return the limiter’s 429 error and an integer `Retry-After` from 1 through 900 seconds.

The backend uses one in-memory limiter instance shared by admin, manager, and staff login routes in a process. This script exercises the manager route only. **Run it only with a fresh limiter window** on an isolated process/IP. The test does not restart or reset the application. If that IP has already used the budget, the first 100 assertions will fail.

```powershell
$env:TEST_ENV = 'local'
$env:BASE_URL = 'http://127.0.0.1:8000'
$env:ALLOW_RATE_LIMIT_TEST = 'YES'
k6 run load-testing/rate-limit/login-rate-limit.js
```

For staging, also set `STAGING_HOST_ALLOWLIST` and `ALLOW_STAGING_TESTS=YES`, plus `ALLOW_STAGING_RATE_LIMIT_TEST=YES`.

## Payment tests

### Offline HMAC tests

`payments/payment-crypto.test.js` is offline. It checks checkout HMAC over `orderId|paymentId` and webhook HMAC over the exact raw body bytes. It uses synthetic secrets and does not connect to MongoDB or Razorpay.

```powershell
node --test load-testing/payments/payment-crypto.test.js
```

### Webhook route and settlement tests

`payments/payment-webhook.test.js` starts the actual backend app on loopback, sends raw HTTP request bytes through the Express webhook parser and route, and checks a valid signature, invalid signature rejection, and duplicate event ID handling. Razorpay payment/order fetches are replaced with local mocked responses; no Razorpay request is made.

`payments/payment-settlement.test.js` checks eight concurrent settlement calls released from a synchronization barrier. It verifies unique consecutive customer numbers, the daily counter value, repeat-settlement idempotency, and duplicate webhook idempotency. Both suites require MongoDB replica-set transactions and write only to `hotel_feedback_loadtest`.

```powershell
$env:TEST_ENV = 'local'
$env:ALLOW_MUTATING_TESTS = 'YES'
$env:TEST_DATABASE_CONFIRMATION = 'DEDICATED_TEST_DATABASE'
$env:APP_DATABASE_ENV = 'test'
$env:NODE_ENV = 'development'
$env:PAYMENT_TEST_DATABASE_NAME = 'hotel_feedback_loadtest'
$env:PAYMENT_TEST_MONGODB_URI = '<URI whose database path is hotel_feedback_loadtest on a local replica set>'
node --test load-testing/payments/payment-webhook.test.js load-testing/payments/payment-settlement.test.js
```

The connection helper checks the actual connected database name and host before these tests write, then verifies the replica-set response. Staging additionally needs `ALLOW_STAGING_MUTATIONS=YES` and `STAGING_DATABASE_HOST_ALLOWLIST` containing the relevant exact database hosts. These tests do not call Razorpay. Successful webhook route tests use mocked SDK methods.

### Razorpay test-mode order integration

`payments/payment-order.js` is a one-iteration k6 test that first verifies the live backend database through `/api/health`, then logs in as staff, creates one idempotent order, retries the same idempotency key, and checks invalid checkout signature rejection. The backend enforces an `rzp_test_` key ID. It never completes a payment. Set the same local k6 safeguards as feedback writes plus `ALLOW_RAZORPAY_TEST_ORDER=YES` and `PAYMENT_TEST_HOTEL_ID`. The order request runs only after the actual connected database preflight matches `hotel_feedback_loadtest` and the configured database host.

## Result files

- k6 summaries remain under `results/feedback/`, `results/rate-limit/`, and `results/payments/performance/` and contain k6 metrics.
- Node unit/integration summaries are separate under `results/payments/unit-integration/` and contain test counts and per-test durations.
- Filenames include timestamps and random suffixes. Node summaries use exclusive file creation, so an existing file cannot be overwritten. k6 filenames use a timestamp and a long random suffix to make accidental collisions extremely unlikely.
- Historical GET result files, `.env.tests`, and `hotels-load-test.js` are unchanged.

## Backend database selection

For local testing, set these backend variables before starting the app:

```text
NODE_ENV=development
APP_DATABASE_ENV=test
MONGODB_URL=mongodb://127.0.0.1:27017
```

This selects exactly `hotel_feedback_loadtest`. Do not set `APP_DATABASE_ENV=test` in Render or any production deployment. Keep production `NODE_ENV=production`, leave `APP_DATABASE_ENV` unset, and keep `MONGODB_URL` as the existing production cluster base URI. The default database remains `hotelFeedbackManagementSystem`.

## Known feedback validator defect

`backend/src/middlewares/validateFeedback.middleware.js` calls `.trim()` on `contact`, `userName`, and `hotelId` before validating their types (lines 38, 62, and 67). Numeric values can produce HTTP 500 instead of 400. The validation script reports this; it does not change backend code.
