# Additional API test setup

This directory keeps the original `hotels-load-test.js`, `.env.tests`, and existing result files. The scripts below are separate from that GET load test. Nothing in this setup runs automatically, and none of the scripts delete database records.

## Environment safety

Every k6 test requires an explicit `TEST_ENV` (`local` or `staging`) and `BASE_URL`.

- `TEST_ENV=local` only permits `localhost`, `127.0.0.1`, or `::1` over HTTP.
- `TEST_ENV=staging` requires HTTPS, `STAGING_HOST` to exactly match the host in `BASE_URL`, and `ALLOW_STAGING_TESTS=YES`.
- The known production app hosts `hotel-feedback-management-system.onrender.com` and `hotel-feedback-management-system.vercel.app` are rejected.
- Database-mutating k6 tests require `ALLOW_MUTATING_TESTS=YES` and `TEST_DATABASE_CONFIRMATION=DEDICATED_TEST_DATABASE`. Staging mutations additionally require `ALLOW_STAGING_MUTATIONS=YES`.
- Login limiter testing requires `ALLOW_RATE_LIMIT_TEST=YES`; staging additionally requires `ALLOW_STAGING_RATE_LIMIT_TEST=YES`.

The test process cannot inspect which MongoDB URI the separate backend process is using. `TEST_DATABASE_CONFIRMATION` is an explicit operator confirmation, not a remote database check. Start the backend with `MONGODB_URL` pointed at a dedicated nonproduction MongoDB deployment before running write or order tests. The backend appends its fixed database name, `hotelFeedbackManagementSystem`, to `MONGODB_URL`; use a separate local/test cluster so that this database name cannot refer to production data.

For Node settlement integration tests, `PAYMENT_TEST_MONGODB_URI` must point directly to a dedicated database whose name includes `test` or `loadtest`. The helper checks that the host is loopback for local tests, or exactly matches `PAYMENT_TEST_MONGODB_HOST` for staging, and verifies MongoDB reports a replica set. Staging DB tests also require `ALLOW_STAGING_MUTATIONS=YES`.

Use a dedicated test hotel. Feedback and order tests create records and retain them in the test database. The test setup deliberately does not clean up records.

## Feedback

`feedback/feedback-validation.js` sends one low-volume batch of invalid payloads. It expects HTTP 400 and the API error envelope. These cases fail in the validation middleware before the hotel lookup or feedback write. Three wrong-type cases are included to expose a current validator issue described below.

`feedback/feedback-write.js` sends five valid feedback requests by default with a single VU. It makes fresh synthetic contacts so requests create separate reviews instead of updating the same contact’s review. Set `FEEDBACK_ITERATIONS` from 1 through 10 to adjust this small run. This test changes feedback and hotel rating data; use only a dedicated test hotel and test database.

PowerShell setup and commands:

```powershell
$env:TEST_ENV = 'local'
$env:BASE_URL = 'http://127.0.0.1:8000'
$env:FEEDBACK_TEST_HOTEL_ID = '<dedicated test hotel ObjectId>'
k6 run load-testing/feedback/feedback-validation.js

$env:ALLOW_MUTATING_TESTS = 'YES'
$env:TEST_DATABASE_CONFIRMATION = 'DEDICATED_TEST_DATABASE'
$env:FEEDBACK_ITERATIONS = '5'
k6 run load-testing/feedback/feedback-write.js
```

Both k6 summaries include request count, throughput, failure rate, latency percentiles, and checks. Files are created under `results/feedback/` with a timestamp and random suffix.

## Login rate limiter

`rate-limit/login-rate-limit.js` sends exactly 101 sequential requests from one VU to `POST /api/managers/login`, using an empty JSON body. The first 100 should pass the limiter and reach login validation (HTTP 400); request 101 should return HTTP 429 and a positive `Retry-After` header. This avoids a valid login and any DB write.

The limiter uses one in-memory store shared by the admin, manager, and staff login routes in a backend process. Its 100-request budget is shared across those routes for the same `req.ip`, with a 15-minute window starting at the first request. The test consumes that IP’s budget. Run it on an isolated local process or an isolated staging instance with no normal users sharing its egress IP. Wait for the window to reset or restart the isolated local backend before another limiter test.

```powershell
$env:TEST_ENV = 'local'
$env:BASE_URL = 'http://127.0.0.1:8000'
$env:ALLOW_RATE_LIMIT_TEST = 'YES'
k6 run load-testing/rate-limit/login-rate-limit.js
```

The summary is written to `results/rate-limit/` with a timestamp and random suffix. The `rate_limit_first_100_allowed` counter and the two check-rate metrics make it clear whether requests 1–100 and 101 behaved as expected.

## Payment tests

### Offline signature checks

`payments/payment-crypto.test.js` uses Node’s built-in test runner. It creates local synthetic HMAC signatures and checks valid, tampered, and wrong-secret cases. It does not connect to a database or Razorpay.

```powershell
node --test load-testing/payments/payment-crypto.test.js
```

### Webhook handler and settlement tests

`payments/payment-webhook.test.js` sends synthetic raw request bytes directly to the existing webhook handler, signs those bytes with a random local test secret, and checks rejection of an invalid signature plus duplicate event delivery. Its successful event is intentionally unsupported by Razorpay, so it exercises signature parsing and event-ID idempotency without calling Razorpay.

`payments/payment-settlement.test.js` creates synthetic captured-payment/order fixtures and calls the existing settlement service. It checks eight simultaneous settlements for the sequence `1..8`, no duplicates, one counter increment for repeated settlement, and duplicate webhook event idempotency. It does not call Razorpay or create a payment.

These tests write payment requests, attempts, daily counters, and webhook event rows to the dedicated test database. They do not delete those rows. The database must be a transaction-capable MongoDB replica set.

```powershell
$env:TEST_ENV = 'local'
$env:TEST_DATABASE_CONFIRMATION = 'DEDICATED_TEST_DATABASE'
$env:PAYMENT_TEST_MONGODB_URI = '<URI for a dedicated replica-set database named with test or loadtest>'
node --test load-testing/payments/payment-webhook.test.js load-testing/payments/payment-settlement.test.js
```

Each Node test file writes a timestamped JSON pass/fail summary under `results/payments/`.

### Razorpay test-mode order creation

`payments/payment-order.js` is a one-iteration k6 integration test. It reads staff name, hotel ID, and shared staff password from the existing `.env.tests` without printing them. It logs in once, then calls `POST /api/payments/staff/requests` with a unique idempotency key and a small INR amount. It verifies an `OPEN` payment request and a returned key ID beginning with `rzp_test_`.

The same run retries the request using the same idempotency key and checks that it returns HTTP 200 with the same request/order IDs. It then posts a deliberately invalid checkout signature and checks for HTTP 401; that rejection occurs before the controller contacts Razorpay.

This creates one MongoDB payment-request row and one Razorpay **test-mode order**. It does not open checkout or initiate a payment. The local/staging backend must have only `RAZORPAY_API_KEY_TEST_ONLY_MODE` and `RAZORPAY_API_SECRET_TEST_ONLY_MODE` configured with test credentials. The test key ID check is also enforced on the response.

```powershell
$env:TEST_ENV = 'local'
$env:BASE_URL = 'http://127.0.0.1:8000'
$env:ALLOW_MUTATING_TESTS = 'YES'
$env:TEST_DATABASE_CONFIRMATION = 'DEDICATED_TEST_DATABASE'
$env:ALLOW_RAZORPAY_TEST_ORDER = 'YES'
$env:PAYMENT_TEST_HOTEL_ID = '<dedicated test hotel ObjectId matching hotel_id_for_staff in .env.tests>'
# Optional overrides when the credentials in .env.tests are not seeded in this test environment:
# $env:STAFF_NAME = '<test staff name>'
# $env:STAFF_HOTEL_ID = '<same dedicated test hotel ObjectId>'
# $env:STAFF_PASSWORD = '<test shared staff password>'
k6 run load-testing/payments/payment-order.js
```

The order summary is written to `results/payments/` with a timestamp and random suffix. No test in this setup uses live Razorpay credentials or initiates a payment.

The offline suite verifies the checkout and webhook HMAC helpers with synthetic secrets. The webhook HTTP-handler test uses a signed unsupported event, so it verifies raw-body signature and duplicate event-ID handling without calling Razorpay. Supported `order.paid` handling is covered through the settlement service with synthetic payment/order objects. A successful checkout-verification controller path is not simulated: that path fetches a real payment and order from Razorpay, and this setup does not initiate a test payment. A future route-level success test would need a mocked Razorpay HTTP transport; it should not use a live credential or create a real payment.

## Expected backend issue exposed by validation tests

The current feedback validator calls `.trim()` on `contact`, `userName`, and `hotelId` without checking their types first ([`validateFeedback.middleware.js`](../backend/src/middlewares/validateFeedback.middleware.js:38), lines 38, 62, and 67). Numeric values can produce a TypeError and HTTP 500 instead of a validation HTTP 400. The validation k6 script expects 400 for these cases, so those checks will correctly report failures until the backend is separately fixed. This setup does not modify the backend.

## Results and retention

New JSON summaries are stored only in:

- `results/feedback/`
- `results/rate-limit/`
- `results/payments/`

Every summary filename contains a run timestamp and suffix. Existing GET test files, `.env.tests`, and historical JSON results are left untouched. No mutating command is run by this README or by another test script; each category is started manually with its required opt-in environment variables.
