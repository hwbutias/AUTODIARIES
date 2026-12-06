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

- Node.js 22.13+ with Express 5 and server-rendered EJS templates. Pages load fast and work without JavaScript.
- SQLite through Node's built-in `node:sqlite`. The database is a single file in `DATA_DIR`.
- sharp for image optimisation and nodemailer for email.
- The Manrope font is self-hosted (SIL Open Font License).

## Running locally

```bash
npm install
cp .env.example .env     # then edit values
npm run dev              # http://localhost:3000, admin at /admin
npm test                 # end-to-end test suite
```

If `.env` is missing, the server seeds demo vehicles and creates the admin login `admin@autodiaries.local` / `admin12345`. **Change this before launch.**

## Deploying to production

1. Use any host that runs Node 22.13+ and keeps a persistent disk, such as a VPS, Render, Railway or Fly.io. Put it behind HTTPS (SSL). Most platforms provide this; on a VPS use Caddy or nginx with Let's Encrypt.
2. Set the environment variables from `.env.example`. In particular:
   - `NODE_ENV=production`
   - `SESSION_SECRET` (a long random string)
   - `SITE_URL`
   - `ADMIN_EMAIL` and `ADMIN_PASSWORD`
   - the `SMTP_*` settings. For Gmail, use an App Password with `smtp.gmail.com`.
   - `SEED_DEMO=0`, so you launch with an empty inventory.
3. Point `DATA_DIR` at the persistent disk and **back it up regularly**. It holds the database and all uploaded photos.
4. `npm ci --omit=dev && npm start`
5. Optional: set `GA_MEASUREMENT_ID` to add Google Analytics alongside the built-in analytics.

## Project layout

```
server.js            entry point
src/app.js           Express setup, security headers, sessions
src/routes/public.js public pages and forms
src/routes/admin.js  admin dashboard
src/db.js            SQLite schema
src/vehicles.js      inventory queries and search
src/enquiries.js     form validation and email notifications
src/analytics.js     visitor and conversion tracking
views/               EJS templates (pages, partials, admin)
public/              CSS, JS, fonts, logo
test/                end-to-end tests
```

## Next phases (from the PRD)

Phase 2 will add customer accounts and favourites, vehicle comparison, an import cost calculator and automated customer notifications. Phase 3 will add online reservations and deposits, financing enquiries and a customer portal. The data model leaves room for both.
