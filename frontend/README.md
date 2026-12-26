# GM Car Rental application

Run these commands from `frontend/` with Node.js 22 and npm. The storefront, staff pages and server routes are one Next.js application.

## Local setup

1. Run `npm ci`.
2. Set `GM_ADMIN_PASSWORD` in `.env.local`. A random password was already generated for this Mac. For a new installation, use a unique password of at least 16 characters. The following creates the local file only if it is missing.

```sh
if [ ! -e .env.local ]; then
  (umask 077 && printf 'GM_ADMIN_PASSWORD=%s\n' "$(openssl rand -hex 24)" > .env.local)
fi
```

3. For a development preview run `npm run dev -- --hostname 127.0.0.1 --port 3195`. For a production preview run `npm run build` followed by `npm run start -- --hostname 127.0.0.1 --port 3195`.
4. Open [the website](http://127.0.0.1:3195) or [the staff inbox](http://127.0.0.1:3195/admin/bookings). Sign in with the value of `GM_ADMIN_PASSWORD`. The shared staff session expires after eight hours. Changing the password and restarting the server invalidates existing sessions.

Local requests persist in `data/gm.db`. To change this, set `GM_LOCAL_DB` to a local file path outside public assets. Protect the database and its backups as customer data. Credentials, local data and test results are excluded from Git.

## Deployment

Use `frontend` as the Vercel project root. Set the following server-only environment variables separately for preview and production. Use distinct databases and credentials in each environment.

| Variable | Value |
| --- | --- |
| `GM_ADMIN_PASSWORD` | A new random staff password, at least 16 characters |
| `TURSO_DATABASE_URL` | The persistent database URL starting with `libsql://` or `https://` |
| `TURSO_AUTH_TOKEN` | A database token permitted to create tables and read and write requests and sessions |

The connection creates tables and the availability index on first use. When remote settings are incomplete on Vercel, the catalogue is readable and the app declines new requests. The website does not use the old PHP API or the root Compose setup. Do not upload local environment files or copy local test data into production.

## Catalogue and availability

- Edit `src/lib/catalogue.ts`. Add a local image under `public/fleet/` and use its public path in `images[0]`. Homepage picks are listed in `src/app/page.tsx`. The current default is KKIA, location 5, in `src/lib/rental.ts` and `src/lib/format-trip.ts`.
- The same vehicles must serve both ends of a trip. Opening hours use local time and accept a format such as `8:00 AM - 6:00 PM`. The current choices use 30-minute intervals.
- Estimates count each started 24 hours and combine complete 7-day and 30-day rates with remaining days. Extras are per rental day. The deposit is shown separately. Staff verify the final price manually.
- Requests preserve a snapshot of the quote and selected extras. Pending requests can be withdrawn. Confirmed rentals, cars out with customers and staff blocks affect availability. An overdue car remains unavailable until checked in. One vehicle ID represents one car. Two rentals may meet exactly at a return time. There is no turnaround buffer.
- Confirm a request in `/admin/bookings`. Use **Check out** and **Check in** to record times, mileage, fuel and condition notes. Handovers are separate records. Use `/admin/dashboard` to see upcoming or overdue handovers and `/admin/vehicles` to manage service and offline booking blocks.
- Use the status filters, exact reference search and Refresh button in the inbox. New requests do not send email, WhatsApp or SMS notifications.

## Verification

```sh
npm run lint
npm test
npm run build
npm run test:e2e
npm audit
```

The browser suite requires local Chrome and port 3197. It starts a production server with a temporary database and random staff credentials. Tests do not use your normal inbox. The legacy simulated checkout, accounts and management screens are redirected to the tracker or the protected inbox.
