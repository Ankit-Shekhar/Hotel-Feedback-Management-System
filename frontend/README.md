# Frontend (Vite + React)

## Local development
1. Install dependencies:
	`npm install`
2. Copy env template and set backend URL:
	`cp .env.example .env`
3. Start dev server:
	`npm run dev`

## Required environment variable
- `VITE_API_BASE_URL`:
  Full backend API base URL, including `/api`.

Example:
`VITE_API_BASE_URL=https://your-render-backend.onrender.com/api`

## Production build
- `npm run build`
- `npm run preview`

## Vercel deployment notes
- This project includes `vercel.json` with SPA rewrites so deep links work.
- In Vercel project settings, add:
  - `VITE_API_BASE_URL=https://<your-render-domain>/api`
- Redeploy frontend after backend URL or CORS origin changes.

## User flows

- **Customer:** open `Customer` in the navigation, allow browser location, and choose a radius. The browser location is reused for two hours; the customer can refresh it from the nearby hotels page. All hotels with saved coordinates in the radius are shown, ranked by average overall rating; hotels with no reviews have a zero rating.
- **Manager:** open `Manager`, create an account, and register the hotel while at its premises so the browser can save its location. Add at least one photo during registration, then build the gallery over time up to 10 photos. Managers can replace or remove individual photos and drag them to reorder; the first photo is used in listings. Hotel details show the complete gallery.
- **Staff:** open `Staff` and sign in with name, hotel ID, and the shared password from the hotel manager. Enter the INR bill and generate a five-minute payment QR; customers can retry before expiry and may skip feedback after paying.
- **Admin:** open the dashboard to add hotels with their address and coordinates. From Hotel management, open a hotel for reviews in groups of five or permanently delete it and its associated reviews/payment records.

Browser geolocation requires HTTPS in production. Customer coordinates are stored in local browser storage for two hours and sent to the backend only when loading nearby hotel results.
