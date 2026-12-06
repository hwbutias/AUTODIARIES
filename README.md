# AutoDiaries Website

The official AutoDiaries website: a digital showroom and lead-generation platform for a car dealership and USA vehicle import business in Adenta, Accra, Ghana. This implements **Phase 1 (MVP)** of the product requirements document.

## What's included

**Public site**
- **Home**: hero with quick search, featured vehicles, services overview, "Why AutoDiaries", testimonials, promo banners, contact strip.
- **Inventory** (`/inventory`): search by make or model, filters for price (GH₵), year, body type, transmission and fuel, plus sorting and pagination. Sold cars are hidden unless the visitor asks to see them.
- **Vehicle details** (`/inventory/2022-toyota-land-cruiser-vxr`): SEO-friendly URLs, a photo gallery (swipe and keyboard friendly), full specs, features and description. Customers can send an enquiry, request a call back, chat on WhatsApp or call.
- **Import Services**: USA sourcing, Copart & IAAI auctions, purchasing, shipping, clearing, FAQ, and a "Request a Vehicle Import Quote" CTA.
- **Request a Vehicle**: a sourcing or import request form with name, phone, email, make, model, year range, budget and requirements.
- **About** and **Contact** (with Google Map and contact form).
- WhatsApp buttons everywhere go to `wa.me/233506342406` with a pre-filled message (it mentions the vehicle when there is one). Clicks are counted.
- SEO: page titles and descriptions, canonical links, Open Graph tags, schema.org `AutoDealer`/`Car` data, `sitemap.xml` and `robots.txt`.

**Admin dashboard** (`/admin`)
- **Vehicles**: add, edit or remove listings; upload several photos (automatically resized to WebP); reorder photos and set the cover; update prices; mark vehicles available, reserved or sold; publish or hide; feature on the homepage.
- **Enquiries**: one inbox for vehicle enquiries, call-backs, contact messages, sourcing requests and import quotes. Filter and search, see customer contact details, update status (new → contacted → in progress → converted / closed), add follow-up notes, reply on WhatsApp in one click, export to CSV.
- **Website content**: edit the hero text and photo, homepage highlights, featured vehicles, the About page text and contact details. Also manage **promo banners** and **testimonials**.
- **Analytics**: visitors, page views, most viewed vehicles, enquiries, sourcing requests, WhatsApp clicks, visitor-to-lead rate and lead-to-sale conversion, over 7, 30 or 90 days.
- **Accounts**: change your password and add or remove administrators.
- Every new enquiry is emailed to the team (SMTP), and always saved in the database.

**Security**: bcrypt-hashed passwords, rate-limited login, signed HTTP-only session cookies, CSRF tokens on every form, Helmet security headers with a strict Content Security Policy, parameterised SQL, escaped output, image uploads re-encoded with sharp (so non-images are rejected), and a honeypot plus rate limiting against form spam.

## Tech stack

- Node.js 22 with Express 5 and server-rendered EJS templates. Pages load fast and work without JavaScript.
- The database is **libSQL (SQLite)**. Locally it's a file in `DATA_DIR`; on Vercel it's a hosted [Turso](https://turso.tech) database.
- Photos are resized to WebP with sharp and stored on local disk, or in **Vercel Blob** in production. The admin shrinks photos in the browser and uploads them one at a time, so no request goes over Vercel's 4.5 MB limit.
- Email is sent with nodemailer over SMTP.
- The Manrope font is self-hosted (SIL Open Font License).

## Running locally

```bash
npm install
cp .env.example .env     # optional locally
npm run dev              # http://localhost:3000, admin at /admin
npm test                 # end-to-end test suite
```

Locally, without a `.env`, the server seeds demo vehicles and creates the admin login `admin@autodiaries.local` / `admin12345`.

## Deploying to Vercel

Vercel runs the site as serverless functions, which have no permanent disk. So the database lives in Turso and photos live in Vercel Blob. Both are added from the Vercel dashboard.

1. **Import the project.** At [vercel.com/new](https://vercel.com/new), import the GitHub repository `hwbutias/AUTODIARIES`. Leave the framework preset as **Other**; `vercel.json` already configures everything. The first deployment will show an error page until steps 2–4 are done. That's expected.
2. **Add the database.** In the project, open **Storage → Create Database → Turso** (Marketplace), create a database and connect it to the project. This adds `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`. If you create the database on turso.tech instead, add those two variables yourself.
3. **Add photo storage.** Open **Storage → Create → Blob**, create a store and connect it to the project. This adds `BLOB_READ_WRITE_TOKEN`.
4. **Add environment variables** under **Settings → Environment Variables**:
   - `SESSION_SECRET` (required): a long random string, for example from `openssl rand -hex 32`.
   - `ADMIN_EMAIL` and `ADMIN_PASSWORD` (required): the first admin login. The password needs at least 10 characters.
   - `NOTIFY_EMAIL` plus the `SMTP_*` settings, for enquiry emails. For Gmail, use a Google App Password.
   - `SEED_DEMO=1` (optional): only if you want the sample cars on the live site for a demo.
5. **Redeploy.** Go to **Deployments → ⋯ → Redeploy**. Tables and the admin account are created on the first request.
6. **Custom domain (optional).** Add it under **Settings → Domains** and set `SITE_URL` to it, for example `https://www.autodiaries.com.gh`.

From then on, every push to the production branch deploys automatically. Turso and Vercel Blob keep their own backups and redundancy.

### Other hosts

Any host with Node 22 and a persistent disk also works without Turso or Blob, for example a VPS, Render, Railway or Fly.io:
1. Set `NODE_ENV=production`, `SESSION_SECRET`, `ADMIN_EMAIL` and `ADMIN_PASSWORD`, and point `DATA_DIR` at the persistent disk.
2. Run `npm ci --omit=dev && npm start` behind HTTPS.
3. Back up `DATA_DIR`.

## Project layout

```
server.js            entry point
src/app.js           Express setup, security headers, sessions
src/routes/public.js public pages and forms
src/routes/admin.js  admin dashboard
src/db.js            schema + libSQL client (SQLite file or Turso)
api/index.js         Vercel serverless entry
vercel.json          Vercel routing & function config
src/vehicles.js      inventory queries and search
src/enquiries.js     form validation and email notifications
src/analytics.js     visitor and conversion tracking
views/               EJS templates (pages, partials, admin)
public/              CSS, JS, fonts, logo
test/                end-to-end tests
```

## Next phases (from the PRD)

Phase 2 will add customer accounts and favourites, vehicle comparison, an import cost calculator and automated customer notifications. Phase 3 will add online reservations and deposits, financing enquiries and a customer portal. The data model leaves room for both.
