# Varuflow's website

The public site in Swedish (`/sv`) and English (`/en`), built with Next.js. How it is made and the rules for changing it are in `AGENTS.md`.

```bash
npm install
npm run dev      # http://localhost:3000
npm run build
npm start        # then, in another window: npm test (needs playwright)
```

Settings, all optional: `NEXT_PUBLIC_SITE_URL` (this site's address), `NEXT_PUBLIC_APP_URL` (the app, for "Start free trial"), `APP_API_URL` (where demo requests are sent).
