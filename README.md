# DAMTS – React Dashboard

A complete React-based vehicle monitoring and fleet management dashboard featuring a custom-developed frontend, API integration, interactive dashboard modules, and PHP-based OTP authentication.

**Live Website:** https://rresearchlab.com  
**GitHub Repository:** https://github.com/OnlyRahulsGithub/DAMTS-React-Dashboard

## Project Overview

DAMTS is a vehicle monitoring and fleet management web application developed using React.js.

The project includes complete frontend development, interactive dashboard interfaces, API integration for vehicle-related data, and integration with the existing PHP-based authentication system.

## My Contributions

- Developed the complete frontend using React.js.
- Designed and implemented the login interface and dashboard UI.
- Integrated APIs for vehicle-related data and dashboard functionality.
- Developed interactive Playback, Camera and Map modules.
- Integrated OBD/GPS telemetry data into the dashboard.
- Connected React authentication flow with the existing PHP OTP backend.
- Built and deployed the production application on Hostinger.
- Tested Python-based AI detection functionality on live and recorded video streams.
- Verified object detection results through bounding boxes and labels displayed on video.

## Technologies Used

- React.js
- JavaScript
- CSS3
- Vite
- PHP
- REST API Integration
- Python-based AI Detection Module (Testing)
- HTML5

## Key Modules

- React login interface
- OTP authentication
- Vehicle monitoring dashboard
- Live video monitoring
- Video playback
- Interactive map
- OBD/GPS telemetry
- AI-based Live Video Detection
- AI-based Recorded Video Detection
- Object Detection with Bounding Boxes and Labels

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

The application uses the existing PHP backend for OTP authentication and session management.

## Technical Verification Checklist

- [ ] Confirm API base URL and `config` response with the backend team.
- [ ] Verify device list, telemetry row format, coverage ranges and HLS URLs with a real device.
- [ ] Verify CORS/session settings and PHP logout URL on the final domain.
- [ ] Replace the fixed OTP fallback with a real SMS provider and test OTP expiry/rate limiting.
- [ ] Test live video, playback, map and OBD/GPS data on the deployed domain.

## Developer

**Rahul Khatri**

Frontend Development | React.js | Java Full Stack Development
