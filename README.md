# DAMTS – React Dashboard

A web-based vehicle monitoring and fleet dashboard built with React, integrated with an existing PHP authentication backend.

**Live Website:** https://rresearchlab.com  
**GitHub Repository:** https://github.com/OnlyRahulsGithub/DAMTS-React-Dashboard

## Project Overview

DAMTS is a vehicle monitoring dashboard designed to present vehicle-related information through a centralized web interface.

The project involves converting the existing dashboard interface into a React-based application while retaining the existing PHP authentication and backend integration.

## Technologies Used

- React.js
- JavaScript
- CSS3
- Vite
- PHP (existing authentication backend)
- HTML5

## Key Modules

- React-based login interface
- OTP authentication integration
- Vehicle monitoring dashboard
- Live video monitoring
- Video playback
- Map interface
- OBD/GPS telemetry integration

## Project Structure

```text
DAMTS_React_Conversion_Working_Copy/
├── public/
├── src/
│   ├── App.jsx
│   ├── App.css
│   ├── index.css
│   └── main.jsx
├── package.json
├── package-lock.json
├── vite.config.js
└── index.html
```

## Run Locally

Install dependencies:

```bash
npm install
```

Start development server:

```bash
npm run dev
```

Create production build:

```bash
npm run build
```

## Deployment

The React production build is deployed on Hostinger.

The existing PHP authentication backend is retained for OTP verification and session handling.

## Technical Verification Checklist

- [ ] Confirm API base URL and `config` response with the backend team.
- [ ] Verify device list, telemetry row format, coverage ranges and HLS URLs with a real device.
- [ ] Verify CORS/session settings and PHP logout URL on the final domain.
- [ ] Replace the fixed OTP fallback with a real SMS provider and test OTP expiry/rate limiting.
- [ ] Test live video, playback, map and OBD/GPS data on the deployed domain.

## Developer

**Rahul Khatri**

Frontend Development | React.js | Java Full Stack Development

