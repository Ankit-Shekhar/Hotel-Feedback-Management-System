# Backend (Express + MongoDB)

## Local development
1. Install dependencies:
   `npm install`
2. Copy env template:
   `cp .env.example .env`
3. Set required values in `.env`.
4. Run dev server:
   `npm run dev`

## Production start command
- `npm start`

## Health check
- `GET /api/health`

## Required environment variables
- `MONGODB_URL`
- `CORS_ORIGIN` (comma-separated if multiple origins)
- `ADMIN_TOKEN_SECRET`
- `MANAGER_TOKEN_SECRET`
- `STAFF_TOKEN_SECRET`
- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_API_KEY`
- `CLOUDINARY_API_SECRET`

## Redis cache
- Set `REDIS_URL` (or `REDIS_HOST` + `REDIS_PORT` and optional username/password) to a shared Redis service to enable cross-instance caching.
- Cached reads include hotel listings/details, nearby hotel searches, paginated and recent reviews, admin dashboard/analytics, and manager dashboards.
- Cache entries expire automatically and are invalidated when hotel or review data changes. If Redis is unavailable, requests fall back to MongoDB.

## Other optional environment variables
- `PORT` (default: 8000)
- `ADMIN_TOKEN_EXPIRY` (default: `7d`)
- `MANAGER_TOKEN_EXPIRY` (default: `7d`)
- `STAFF_TOKEN_EXPIRY` (default: `12h`)

## Admin seed safety
- By default, admin seed is disabled.
- To seed once intentionally, set:
  - `SEED_DEFAULT_ADMIN=true`
  - `DEFAULT_ADMIN_USERNAME=<username>`
  - `DEFAULT_ADMIN_PASSWORD=<strong password>`
- Keep `SEED_DEFAULT_ADMIN=false` in production after initial seed.

## Render deployment notes
- Root directory: `backend`
- Build command: `npm install`
- Start command: `npm start`
- Ensure CORS origin includes your Vercel frontend domain.
- Add the shared Redis service connection string as `REDIS_URL`; every backend instance must use the same Redis service for shared cache entries.

## Hotel manager and staff flows

- Managers register and sign in at `/manager` in the frontend. The API uses `POST /api/managers/register` and `POST /api/managers/login`.
- An authenticated manager registers one hotel at `POST /api/managers/hotel`. The request includes hotel fields, 1–10 photos, an exact street address, and browser-provided longitude/latitude. Coordinates are stored as GeoJSON `[longitude, latitude]` and indexed for radius searches. The first uploaded photo is the public listing thumbnail.
- Managers can add photos over time at `POST /api/managers/hotel/photos` (maximum 10 total), replace one at `PUT /api/managers/hotel/photos/:photoId`, remove one at `DELETE /api/managers/hotel/photos/:photoId`, and reorder the gallery at `PATCH /api/managers/hotel/photos/order`. The first photo is always the listing thumbnail. A normalized exact address (including city and state) must be unique; hotel names may repeat.
- Managers can update their hotel details/location and use `GET /api/managers/dashboard?radiusKm=10&page=1&limit=10` to see their reviews and compare ratings with reviewed nearby hotels.
- Managers set the hotel's shared staff password with `PUT /api/managers/staff-password`. Staff sign in at `/staff` using their name, hotel ID, and that password. Staff sessions only expose the hotel identity and the QR feature.
- Public customer discovery uses `GET /api/hotels/nearby?longitude=<lng>&latitude=<lat>&radiusKm=<km>`. It returns every hotel with saved coordinates in range, including hotels with no reviews, sorted by average overall rating.
- Customer coordinates are kept in the browser for two hours. The frontend uses browser geolocation, so production pages must be served over HTTPS.
- Staff enter the bill amount and create a five-minute QR that points to the frontend's public `/pay/:requestId` page; payment confirmation then continues to optional feedback. Set the frontend's `VITE_API_BASE_URL` and backend `CORS_ORIGIN` to the deployed domains.
- Admin hotel creation requires the exact address and hotel coordinates. Admins can edit old hotels to add missing coordinates, open each hotel in dashboard management to page through five reviews, and permanently delete a hotel with its reviews and payment records through `DELETE /api/admin/hotels/:hotelId`.

## Existing data

- Hotels created before location capture was added may have no coordinates. An admin can edit each such hotel and save coordinates; until then it cannot be included in a radius search.
- Feedback submissions with the same hotel and contact update the latest entry for 30 days; after that window, a new feedback entry is created.
