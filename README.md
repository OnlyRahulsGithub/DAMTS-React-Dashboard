# DAMTS Integrated Dashboard

This project combines the supplied React dashboard files with the original PHP DAMTS application files for reference/legacy deployment.

## Included

- `src/` — current React dashboard, Leaflet map, HLS video player, GPS/OBD panels, gauges and responsive layout.
- `legacy-php/index.php` — original PHP phone/OTP sign-in page.
- `legacy-php/dashcam.php` — original PHP dashboard/API client retained unchanged.
- `legacy-php/video/` and `legacy-php/assets/` — original supporting PHP video scripts and static assets.
- `vite.config.js` — development proxy for the DAMTS API.
- `.env.example` — environment configuration template.

## Run the React dashboard

Requires Node.js 20.19+ (Node 24 is suitable).

```bash
npm install
cp .env.example .env
npm run dev
```

Open the local URL printed by Vite (normally `http://localhost:5173`).

For a production build:

```bash
npm run build
npm run preview
```

The generated static site is written to `dist/`.

## API integration used by the React dashboard

The React app follows the API contract used by the supplied original `dashcam.php`:

- `GET /api/v1/config`
- `GET /api/v1/devices`
- `GET /api/v1/devices/{device_id}/coverage?date=YYYY-MM-DD`
- `GET /api/v1/devices/{device_id}/telemetry?date=YYYY-MM-DD`
- `GET /api/v1/devices/{device_id}/telemetry?from_ms={unix_ms}` for live polling

The config response may provide `timezone`, `api_base`, `live_base`, and `playback_base`.

Video URLs are formed from the configured stream hosts:

- Live: `{live_base}/hls/{device_id}/live.m3u8`
- Playback: `{playback_base}/hls/{device_id}/{date}/playlist.m3u8`

In development, `/damts-api` is proxied to `VITE_DAMTS_API_BASE`. In production, the React app calls `VITE_DAMTS_API_BASE` directly. The API host must allow the production frontend origin through CORS, or the hosting server must provide a same-origin reverse proxy. If the API uses cookies, set `VITE_DAMTS_WITH_CREDENTIALS=true` and configure credentialed CORS on the API server.

## Important backend/authentication boundary

The uploaded `public_html` ZIP contains the PHP sign-in page and PHP dashboard client, but it does **not** contain the implementation/source code for the remote `/api/v1/` service or the live/playback streaming servers. Those services remain external and must be reachable at the configured hosts. This project does not fabricate or replace that backend.

The supplied PHP sign-in currently uses a fixed fallback OTP (`123456`) when no SMS provider is connected. Do not expose that fallback in production. Connect and test an SMS provider, configure allowed phone numbers, and review the PHP session/authentication flow before public deployment.

The original PHP login/dashboard files are preserved under `legacy-php/`; they are not silently presented as a React authentication migration. The React dashboard's Logout link is configurable with `VITE_DAMTS_LOGOUT_URL` and must point to the real PHP logout route on your hosting domain.

## Before production deployment

1. Confirm the API base and `config` response with the backend team.
2. Verify device list, telemetry row format, coverage ranges and HLS URLs with a real device.
3. Verify CORS/session settings and the PHP logout URL on the final domain.
4. Replace the fixed OTP fallback with a real SMS provider and test OTP expiry/rate limiting.
5. Run `npm install`, `npm run build`, and test live video, playback, map and OBD/GPS data on the deployed domain.
