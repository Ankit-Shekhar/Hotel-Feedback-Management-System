# Implementation TODOs

## Agreed product scope
- [x] Add hotel manager accounts with ownership of their hotel, secure login, and manager-only hotel data access.
- [x] Let managers register a hotel from its premises, save that browser-provided latitude/longitude as the hotel location, and update the saved location later.
- [x] Add customer browser geolocation with a two-hour reuse window and a manual refresh action.
- [x] Add customer radius search, showing all geolocated hotels inside the selected radius (including hotels with no reviews) and sorting by average overall rating descending.
- [x] Add manager dashboard and hotel analytics scoped to the manager's own hotel, including comparison with nearby hotels inside a manager-selected radius.
- [x] Add hotel staff access using the hotel's shared staff password, with restricted permissions.
- [x] Add staff QR generation that points customers to the corresponding public hotel feedback form.
- [x] Resolve the existing feedback update-window mismatch between the backend's one day and the frontend's stated 30 days.
- [x] Update setup and deployment documentation for the new roles, location behavior, and environment configuration.

## Sequential work plan
1. [x] Establish manager identity, authentication, hotel ownership, and safe admin-seed behavior (backend foundation).
2. [x] Implement manager hotel registration and saved/updateable hotel coordinates; scope manager hotel APIs to owners.
3. [x] Implement customer location reuse/refresh and radius-based hotel discovery.
4. [x] Implement owner-scoped manager dashboard and nearby rating comparison.
5. [x] Implement shared hotel staff credentials and restricted staff authentication.
6. [x] Implement staff QR generation and public feedback deep links.
7. [x] Align review update-window behavior and displayed guidance (30 days).
8. [x] Update documentation and inspect the completed changes for consistency.

## Razorpay test-mode payment work

### Agreed scope
- [x] Enforce test-only Razorpay credentials; accept INR amounts with at most two decimal places.
- [x] Staff create a five-minute payment QR. Failed attempts may retry against it before expiry; new attempts after expiry are rejected.
- [x] Requests with no timely attempt expire; requests with a timely attempt remain pending until verified. Block QR replacement while the prior order is pending or authorized.
- [x] Only verified captured payments receive a per-hotel customer number, sequential within the Asia/Kolkata day; refunds/cancellations change payment status but do not renumber.
- [x] Payment completion routes to optional feedback (skip allowed); public customer reviews remain free.
- [x] Hotel details show average rating and five newest comment reviews, with subsequent groups fetched five at a time.

### Sequential implementation plan
1. [x] Update the written requirements and implementation checklist with the clarified five-minute/payment and hotel-detail behavior.
2. [x] Add backend Razorpay test configuration and durable payment/counter/event models with indexes for idempotency and per-hotel daily numbering.
3. [x] Implement staff order and QR creation, five-minute expiry, payment-attempt tracking, and safe regeneration rules.
4. [x] Implement the raw-body Razorpay webhook endpoint, signature verification, timely-attempt checks, duplicate handling, captured-payment confirmation, and refund status updates.
5. [x] Implement the customer payment route, Checkout handoff, payment status recovery, assigned-number display, and skip-or-submit feedback continuation.
6. [x] Update staff UI with INR amount entry, QR countdown/status, and post-expiry regeneration controls.
7. [x] Add public hotel detail pages with average rating and five-review incremental loading.
8. [x] Update environment/deployment documentation for test keys, webhook secret, endpoint URL, and required event subscriptions; complete a consistency review.

## Hotel discovery and administration updates

- [x] Remove the global API rate limit; keep a 100-request-per-IP, 15-minute limit only on login endpoints.
- [x] Show every geolocated hotel in customer radius search, including hotels with no reviews; add location capture/edit for admin-created hotels.
- [x] Allow duplicate hotel names while rejecting duplicate normalized street addresses within the same city and state.
- [x] Let managers upload and replace a hotel photo gallery of up to ten images; keep the first image as the public thumbnail.
- [x] Let admins permanently delete a hotel and its related reviews/payment records, and view reviews in five-item pages.
