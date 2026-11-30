# Original DAMTS feature audit

| Area | Original PHP dashboard | Supplied React dashboard | Status in current conversion copy |
|---|---|---|---|
| OTP sign-in | `index.php`, PHP session, expiry/lockout, send/verify/reset | Not present | React screen wired to existing PHP POST/session endpoints; production verification pending |
| Session gate | `dashcam.php` redirects unauthenticated users | Not present | React checks protected PHP route on production host |
| Vehicle/date/mode | Present | Present | Existing React controls retained |
| Live/playback HLS | HLS.js, retry handling, status-aware errors | HLS.js basic handling | Local Vite proxy added for API/live/playback; production proxy/CORS pending |
| Recording timeline | Coverage blocks, dynamic zoom, hover labels, wall-clock seeking | Coverage blocks, Fit/1h/6h/24h zoom, hover time/speed, click seek by HLS program date/time, speed chart and playhead | Implemented; browser verification pending |
| Video/telemetry sync | HLS `playingDate` drives GPS, speed, gauges, map and playhead | HLS wall-clock sample interpolation drives selected telemetry, overlays, gauges, map marker and playhead | Implemented; verify against device data |
| Speed chart | Canvas chart with gaps and time axis | Canvas speed chart, telemetry gaps, time axis and playhead | Implemented; visual parity pending |
| Map/GPS | Route segments, moving vehicle, follow, selected-frame point | Leaflet route, follow and frame-synchronized marker; Fix/No Fix, position, altitude, satellites, data time/age | Implemented; visual parity pending |
| Trip summary | Distance, driving time, max/average speed, clips/duration | Distance, driving time, max/average speed and recorded-video duration | Implemented; verify calculations with source data |
| OBD/instrument cluster | Frame-time synchronized RPM/fuel/coolant/heading | Frame-time synchronized RPM/fuel/coolant/heading gauges and OBD fields | Implemented; visual parity pending |
| AI detection | Browser COCO-SSD and GPU API modes, overlays, warnings | Browser COCO-SSD and GPU API modes with timestamped overlays and close-ahead warning | Implemented; GPU endpoint requires device-side verification |
| Fullscreen/PiP | Full overlay support and document PiP bridge | Fullscreen overlays and native video PiP | Partial; document PiP overlay parity remains |
| Mobile navigation | Responsive drawer with vehicle/date/status/logout | Responsive reflow of vehicle/date/status/logout controls | Partial; original drawer interaction not duplicated |
