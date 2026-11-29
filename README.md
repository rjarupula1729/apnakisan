# ApnaKisan

Harvest-alert marketplace connecting small farmers with urban family pools.
Farmers post upcoming harvests -> families mark interest (demand signal, no
payment) -> a cluster coordinator grades produce at the field on harvest day
-> families order -> pooled deliveries keep each farmer's name on their lot.

## Run locally (full stack)

```bash
npm install
npm run dev:all   # web on :5173 + API server on :3001
```

The API server (server/) uses node:sqlite + WebSocket for realtime sync.
All writes are server-authoritative with atomic transactions.

## Static demo (GitHub Pages)

```bash
npm run build:demo   # builds to dist/ with in-browser backend
```

`.github/workflows/deploy.yml` rebuilds and commits the bundle to the repo
root on push to main — requires repo Settings -> Pages -> Source:
"Deploy from a branch" -> branch `main`, folder `/ (root)`.
