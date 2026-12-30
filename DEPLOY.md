# Deploying WATCHER (separate sites)

This hosts the **API + database on Render** and the **three sites on Vercel**
(sign-in, sign-up, admin). Everything is free-tier and can be done from a phone.

You'll end up with 4 URLs:

| Piece | Host | Example URL |
|---|---|---|
| API + database | Render | `https://watcher-api.onrender.com` |
| Sign-in site (main) | Vercel | `https://watcher-client.vercel.app` |
| Sign-up site | Vercel | `https://watcher-enroll.vercel.app` |
| Admin site | Vercel | `https://watcher-admin.vercel.app` |

---

## 1. Database (Neon — free Postgres)

1. Go to [neon.tech](https://neon.tech) → sign up → create a project.
2. Copy the **connection string** (it looks like `postgresql://user:pass@ep-xxx.region.aws.neon.tech/neondb?sslmode=require`).
3. Keep it — you'll paste it as `DATABASE_URL` in step 2.

## 2. Backend on Render (free)

1. Go to [render.com](https://render.com) → sign up with GitHub.
2. New → **Blueprint** → connect the `Watcher` repo.
3. Render reads `render.yaml` and creates the web service.
4. In the service → **Environment** tab, set:
   - `DATABASE_URL` = the Neon string from step 1
   - `APP_SECRET` = any long random string (generate one)
   - `ALLOWED_ORIGINS` = the three Vercel URLs, comma-separated (you can add them after step 3)
5. Deploy. Note the API URL (e.g. `https://watcher-api.onrender.com`).

On first boot it runs migrations automatically. Create the first admin with:

```bash
# from the Render shell, or locally pointing at the same DB
python -m app.cli create-admin --email you@example.com --password 'YourPass123!'
```

(Or set `FIRST_ADMIN_EMAIL` + `FIRST_ADMIN_PASSWORD` in the Render env and redeploy — it bootstraps once.)

## 3. Frontends on Vercel (free)

For each of the three apps (`client`, `enroll`, `admin`):

1. Go to [vercel.com](https://vercel.com) → sign up with GitHub → New Project → import `Watcher`.
2. Set **Root Directory** to `frontend/client` (or `enroll` / `admin`).
3. Framework: Vite. Build command and output are detected automatically.
4. Environment variable:
   - `VITE_API_BASE_URL` = your Render API URL (no trailing slash)
5. Deploy. Repeat for the other two sites.

After all three are live, go back to Render and set `ALLOWED_ORIGINS` to the three Vercel URLs (comma-separated, no spaces or trailing slashes).

## 4. Local development

```bash
make up          # docker-compose for API + Postgres
make seed        # optional demo data
cd frontend/client && npm install && npm run dev
```

See `README.md` for the full local setup.
