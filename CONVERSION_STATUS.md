# DAMTS React conversion — working status

This project copy is based on the supplied original `public_html` archive and the supplied React project archive. The original Hostinger files are not modified.

## Implemented in this working copy

- React OTP sign-in uses the original PHP `send`, `verify`, and `reset` actions; the production session gate and PHP logout hand-off are retained.
- Vehicle selection, date navigation, Live/Playback modes, status pill, and mobile-responsive layout are retained.
- Live and date-based HLS playback use the existing API/stream hosts. The local Vite proxy includes API, live, playback, and media origins; the HLS loader rewrites media segment URLs through `/damts-media` to avoid the segment CORS failure observed during local playback.
- Video wall-clock time from HLS `playingDate` now drives the selected telemetry sample, GPS/OBD values, instrument gauges, speed overlay, frame-time label, map vehicle marker, recording status, and timeline playhead.
- The recording timeline now renders coverage blocks, dynamic Fit/1h/6h/24h zoom, hover time/speed, click-to-seek by HLS program date/time, and a speed-vs-time chart with gaps between missing telemetry periods.
- GPS Fix/No Fix, position, altitude, satellite count, data time and data age are displayed. OBD RPM/fuel/coolant, compass/heading, distance, driving time, max speed, average moving speed and recorded-video duration are shown.
- Browser AI detection uses TensorFlow.js COCO-SSD; GPU-worker mode requests timestamped detections from the original `/api/v1/devices/{device}/ai` endpoint and aligns boxes to the displayed video frame. Close-ahead warning overlays are included.
- Fullscreen and browser Picture-in-Picture controls remain available. The original PHP source and supporting assets are preserved in `legacy-php/` for reference and backend hand-off.

## Verification status

- React JSX syntax was checked with the TypeScript JSX transpiler and passed.
- `npm install` timed out in this environment, so a full Vite production build and browser regression test could not be completed here. Do not treat syntax validation as a successful build or end-to-end verification.
- Live video was previously confirmed by the user after the media CORS proxy fix. The newly added telemetry/timeline/AI paths still need testing against the user's live API/device, especially the GPU AI endpoint and exact telemetry/coverage response values.

## Important production requirements

- Deploy the React build on the same site/origin as the existing `index.php` and `dashcam.php` endpoints, or adjust the PHP endpoint paths. The PHP session cookie must be shared with the React page.
- The React sign-in flow depends on the existing PHP login page accepting the same POST fields (`action=send`, `phone_number`, `action=verify`, `otp`, and `action=reset`).
- Vite proxies work only while running Vite dev/preview. They are not included in a static production build. The production host must provide same-origin reverse-proxy routes or configure CORS on the API/live/playback services for the deployed React origin. Do not assume the production playback CORS issue is fixed by the local Vite proxy.
- The local build was not verified in this environment because dependency installation did not complete. Run `npm install` and `npm run build` on the project workstation before deploying.

## Safety

Keep the original Hostinger `public_html` unchanged until login, dashboard data, live stream, playback, timeline seeking, and all telemetry panels have been verified on the React copy.
