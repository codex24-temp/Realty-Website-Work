# Property website

A self-hosted real estate listings website and private, single-administrator dashboard. The public UI follows the approved powder-blue, soft-lavender and warm-peach glassmorphism reference. Listings are kept empty until the client adds real properties and photographs.

## What is included

- Homepage and searchable listings for sale or rent, homes and apartments, commercial properties, plots, and agricultural land.
- Public Sell page for owner enquiries with contact details, property location, optional price and area, description, and up to 12 photos or videos (40 MB per file, 180 MB per submission). These submissions are stored separately from listings. Owner media is stored outside the public uploads folder and served only to a signed-in administrator.
- Property detail pages with full street address, INR pricing, square-foot area, photos, and viewing-request form.
- Visitor requests require a name and phone number. Email, preferred time and message are optional. There are no visitor accounts, reservations, or payments.
- Private email/password admin with listing creation, editing, publishing, archiving/restoring, photo uploads, inquiry management and deletion, activity history, password change, and per-property 30-day views-to-requests interest rates.
- Real view counts and request records only. No sample listings, photos, reviews, or visitor counters.
- WhatsApp Business Cloud API notification support. Requests are still saved if WhatsApp is not configured or delivery fails; delivery status and a retry action appear in the dashboard.
- Private Sell submissions inbox in the dashboard with contact links, authenticated media previews, follow-up status, internal notes, and deletion of a submission and its uploaded files.
- Privacy Policy and Terms pages, with clearly marked client details that must be completed before public launch.

## Run locally

Requirements: Node.js 22.12 or newer and npm.

On Windows, double-click `Run Website.bat` in the project folder. If this is the first launch and `.env` does not exist, the launcher copies `.env.example` to `.env` and opens it in Notepad. Enter the administrator email and a strong password, save the file, then double-click the launcher again. It installs dependencies if needed, starts the server in a separate visible window, and opens the site when ready. Keep the server window open while using the website; press Ctrl+C in that window to stop it.

1. Install dependencies:

   ```powershell
   npm ci
   ```

2. Create the private environment file:

   ```powershell
   Copy-Item .env.example .env
   ```

3. Generate a session secret and put the result in `.env` as `SESSION_SECRET`:

   ```powershell
   node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
   ```

4. Before the first start, set `ADMIN_EMAIL` and a strong `ADMIN_PASSWORD` of at least 12 characters in `.env`. The application creates one administrator on first startup; it has no public registration route. After it starts, remove the `ADMIN_PASSWORD` value from `.env`.

5. Start the server:

   ```powershell
   npm start
   ```

6. Visit `http://localhost:3000`. The public site is at `/`, the dashboard is at `/admin`, and `/healthz` reports server availability.

To recover access if the admin password is lost, stop the server, set the replacement `ADMIN_EMAIL` and `ADMIN_PASSWORD` in the private `.env`, and run `npm run admin:reset`. This updates only the admin credentials and keeps the listings and requests. Remove the password from `.env` before restarting the server.

The SQLite database, public listing photos, private seller media, and seller videos are created in `data/`. This folder is intentionally ignored by Git. Back up the database and both upload folders together. Do not put `.env`, credentials, or WhatsApp tokens in browser files or source control.

## Configure the client details

Edit `config.js` for the public business name, logo URL, public phone number, WhatsApp number, and legal contact details. Only public details belong in this file. Leave the hero image empty until the client provides a genuine, licensed property photograph. The supplied favicon is a neutral placeholder mark and should be replaced with the client's approved identity before launch. Legal name, address, privacy email, retention period, and hosting provider replace the marked fields on the legal pages when supplied.

The administrator adds property details from `/admin`. Draft properties remain private. A published property needs its true title, price, category, full address, city and state; add real photos and accurate description before publishing.

## WhatsApp alerts

The integration uses Meta's WhatsApp Business Cloud API. Create and approve a template with six body text parameters in this order:

1. Visitor name
2. Visitor phone
3. Visitor email, or `Not provided`
4. Property title
5. Preferred viewing time, or `Not specified`
6. Visitor message, or `No message`

Then set `WHATSAPP_GRAPH_API_VERSION`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_ALERT_TO`, `WHATSAPP_TEMPLATE_NAME`, and `WHATSAPP_TEMPLATE_LANGUAGE` in the server's private environment. The language code must match the approved Meta template. Never commit the access token. If the template or credentials are missing, the dashboard records the request and shows that WhatsApp is not connected.

Meta's current Cloud API overview documents the `/messages` endpoint and template-message payload: [WhatsApp Business Platform](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview/). A template must be approved before it can be sent: [Meta template message documentation](https://developers.facebook.com/docs/whatsapp/api/messages/message-templates/interactive-message-templates/).

## Hosting and launch

This is a conventional Node.js/Express application, not a static-only site. Host it on a service that runs Node.js and provides persistent storage for SQLite and uploaded files, or configure persistent mounted paths with `DATABASE_PATH`, `UPLOAD_DIRECTORY`, and `SELLER_UPLOAD_DIRECTORY`. Use HTTPS in production and set `NODE_ENV=production` plus a random `SESSION_SECRET` of at least 32 bytes. If a trusted reverse proxy terminates HTTPS, configure `TRUST_PROXY=1` for that deployment.

Before launch, the client still needs to provide or choose:

- Hosting account and connected custom domain.
- Business name, final logo/favicon, genuine property photos, contact phone and WhatsApp number.
- Initial administrator email and password (entered only in the server environment).
- WhatsApp Business account, approved six-parameter template, phone-number ID and server-side access token if automated alerts are required.
- Legal operator name/address/contact, data-retention policy, hosting provider, and a review of the privacy and terms pages against the client's actual practices.

No production domain or provider credentials were supplied, so the app is prepared for local/self-hosted operation and has not been deployed publicly.
