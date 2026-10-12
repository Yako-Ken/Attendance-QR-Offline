# Attendance QR — Offline

An installable **Progressive Web App (PWA)** that records attendance via QR codes and works **fully offline**. Built for reliable use on unstable campus networks: scan and store attendance with zero connection, then sync when back online.

🌐 **Live demo:** https://yako-ken.github.io/Attendance-QR-Offline

## Features

- 📷 QR-based attendance recording
- 📴 100% of core features work offline (service-worker caching)
- 📲 Installable on mobile (Web App Manifest + icons)
- ⚡ Fast repeat loads via Workbox precaching

## Tech Stack

- HTML, CSS, JavaScript
- Service Workers + Workbox (offline caching)
- Web App Manifest (installable PWA)

## Run Locally

No build step needed — it's a static app. Serve the folder over HTTP (service workers require a secure context or `localhost`):

```bash
# with Node
npx serve .

# or with Python
python -m http.server 8080
```

Then open `http://localhost:8080` (or `:3000` for `serve`).

> ⚠️ Opening `index.html` directly via `file://` will not register the service worker. Always use a local server.

## Project Structure

```
├── index.html            # App entry point
├── sw.js                 # Service worker (offline caching)
├── workbox-*.js          # Workbox runtime
├── manifest.webmanifest  # PWA manifest (name, icons, theme)
├── assets/               # App assets
└── icons/                # PWA icons + favicon
```

## Author

**Ahmed Esam Shawky Shebl Elzok** — Information Systems student, Menoufia University
- GitHub: https://github.com/Yako-Ken
