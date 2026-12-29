# GM Car Rental application

Run these commands from `frontend/` with Node.js 22 and npm. The storefront, staff pages and server routes are one Next.js application.

## Local setup

1. Run `npm ci`.
2. Set `GM_LOCAL_ADMIN_PASSWORD` in `.env.local`. Use a unique random password for the initial local Super Admin. The following creates the local file only if it is missing.

```sh
if [ ! -e .env.local ]; then
  (umask 077 && printf 'GM_LOCAL_ADMIN_PASSWORD=%s\n' "$(openssl rand -hex 24)" > .env.local)
fi
```

3. For a development preview run `npm run dev -- --hostname 127.0.0.1 --port 3195`. For a production preview run `npm run build` followed by `npm run start -- --hostname 127.0.0.1 --port 3195`.
4. Open [the website](http://127.0.0.1:3195) or [the staff inbox](http://127.0.0.1:3195/admin/bookings). Sign in as `superadmin` with your initial local password. After setup the database is authoritative. Changing the environment value will not reset an existing account.

Local requests persist in `data/gm.db`. To change this, set `GM_LOCAL_DB` to a local file path outside public assets. Protect the database and its backups as customer data. Credentials, local data and test results are excluded from Git.

## Deployment

Use `frontend` as the Vercel project root. Set the following server-only environment variables separately for preview and production. Use distinct databases and credentials in each environment.

| Variable | Value |
| --- | --- |
| `GM_INITIAL_ADMIN_HASH` | One-time scrypt verifier for a new database. Never enter the plaintext password here. |
| `TURSO_DATABASE_URL` | The persistent database URL starting with `libsql://` or `https://` |
| `TURSO_AUTH_TOKEN` | A database token permitted to create tables and read and write requests and sessions |

The first connection creates the tables and bootstraps an empty account list only. Generate the initial password in a password manager. From the frontend directory, supply it on stdin to `npm run --silent admin:hash` (12–128 characters). Save only the resulting verifier as a branch-specific secret. On later deployments with an existing administrator you can omit that variable. If the database is unavailable or no administrator has been configured, requests fail closed. The former shared password is ignored, and old shared sessions are revoked and blocked in that database once the first administrator exists. The website does not use the old PHP API or the root Compose setup. Do not upload local environment files or copy local test data into production.

## Staff accounts

The first username is `superadmin`. Give this account to the designated administrator privately. Under **Users**, change the initial password, add named accounts, edit profiles, reset passwords or disable and re-enable access. The protected Super Admin can grant or remove the Admin role. Admins can manage staff and change the merchant bank account or QR. Staff can handle rentals, fleet and payment records and can change their own password in **My account**. All users sign in at `/admin/login`. Password changes, resets, role changes and suspension end the affected sessions immediately. Sessions otherwise expire after eight hours. Keep the Super Admin credential in a password manager.

## Clear test records before handover

Sign in as Super Admin. Choose the trash icon or **Delete** beside a record in **Rental requests**, **Schedule**, **Fleet** (cars and blocks) or **Users**. Review the selected record, type `DELETE` and choose **Delete permanently**. For a mistaken payment, open the booking in **Payments** and correct just that entry under **Payment history**.

For multiple records, open **Rental requests → Bulk delete** (`/admin/cleanup`). Search by name, booking reference or vehicle ID. Test and real records appear together. Select individual rows or a group of displayed rows. Changing the search keeps earlier selections. Choose **Review deletion**, check every item, then type `DELETE` and choose **Delete permanently**. Cancel returns to your selection. You can delete up to 2,000 selected records at once.

- A booking includes its payments, correction history, handovers and WhatsApp send logs. This removes access to its invoices and receipts in the app. It cannot return money, recall a WhatsApp message or remove a downloaded PDF. For real rentals use the normal cancellation and refund controls.
- A car includes its uploaded photos. Select every linked booking and service block explicitly or keep that car. Deleting an account signs that user out. The Super Admin and payment setup are excluded. To remove bank details or a QR, open **Payments → Payment setup** separately.
- The server rechecks the Super Admin session and the reviewed data together in a write transaction. If anything changed, refresh and review the current records. There is no undo in the dashboard.

## Catalogue and availability

- Open **Calendar** for a seven-day or monthly view in Sabah time. Free days start a booking with the car and date selected. Open a day with activity for exact hours, blocked periods or booking details. Pending requests have no hold. **Check availability** filters by both locations and exact times.
- For rentals agreed through WhatsApp, phone or in person, choose **Add booking**. Enter customer and trip details. Leave the amount and deposit blank for catalogue values or enter the agreed whole-ringgit amounts for that trip. Extras are added to the agreed rental. **Confirm booking** immediately reserves the car and generates a reference. Choose **Send via WhatsApp** and then **Open confirmation in WhatsApp** for a text draft. Check the number and message, then tap **Send**. Malaysian mobiles can start with 01. Include the country code for international numbers.
- Open an occupied day and choose **Edit booking** to change the car or adjust dates and times before pickup. Both locations stay fixed. After pickup, **Extend rental** allows a later return on the same car. Check the revised total and deposit, then save. The reference and status stay the same. An overlapping reservation, service block or concurrent edit prevents the change.
- For the same car, a shorter standard rental uses the current catalogue price for the new duration. A shorter negotiated rental scales with the ratio of the new and old catalogue prices, up to the previously agreed amount. An extension normally adds the difference in catalogue prices to the original rental. If a cheaper package would erase a positive rental charge, the estimate scales proportionally instead. The deposit stays the same. The one-day and three-day extension buttons count from the return date in the form, even on overdue rentals. Switching cars uses the selected car’s current rates and deposit. Extras keep their original daily prices. Enter agreed amounts to override rental or deposit. The customer can see the update using the original reference and phone number.
- Use **Manage booking → Cancel booking** before handover to release the dates. Use the usual check-out and check-in controls to record actual handovers.

- Open **Fleet → Add car** or **Edit** in the staff area. Set the daily rate and deposit in whole ringgit. Weekly and monthly rates default to seven and thirty daily rates when left blank. The estimator uses the lowest applicable combination. Earlier requests keep their quoted prices.
- Upload up to four JPG, PNG or WebP images per car, up to 15 MB each. The first photo is the cover. Staff can reorder and remove images. Uploads are resized and re-encoded without camera metadata. Keep the originals separately.
- The five original featured cars use scenic illustrations on the homepage. Replacing a cover, brand or model switches that listing to the staff-supplied photo.
- Turn off **Show on website** to hide a car from new searches and requests. Existing bookings and handovers remain accessible. Use a temporary block for servicing.
- Database initialization seeds the sample listings in `src/lib/catalogue.ts` only when creating the fleet table. A compatibility trigger prevents older previews from restoring deleted starter listings. Staff edits and the compressed photos persist in the same database as bookings. Include the full database in backups. Manage pickup points and fees in **Locations**.
- The same vehicles must serve both ends of a trip. Opening hours use local time and accept a format such as `8:00 AM - 6:00 PM`. The current choices use 30-minute intervals.
- Estimates count each started 24 hours and combine complete 7-day and 30-day rates with remaining days. Extras are per rental day. The deposit is shown separately. Staff verify the final price manually.
- A trip outside Sandakan costs an extra RM50 for every rental day and needs at least two days. Known destinations such as KK automatically select **Outside Sandakan**. The checks use place names, so verify the entire route for incomplete addresses, spelling variants and other unrecognised stops. Edit a mismatched pending request in Calendar before confirming, or decline an underpriced change request and ask for a corrected one.
- Requests preserve a snapshot of the quote and selected extras. Pending requests can be withdrawn. Confirmed rentals, cars out with customers and staff blocks affect availability. An overdue car remains unavailable until checked in. One vehicle ID represents one car. Two rentals may meet exactly at a return time. There is no turnaround buffer.
- Confirm a request in `/admin/bookings`. Use **Check out** and **Check in** to record times, mileage, fuel and condition notes. Handovers are separate records. Use `/admin/dashboard` to see upcoming or overdue handovers and `/admin/vehicles` to manage service and offline booking blocks.
- Check the fleet ID before key handover, especially for cars with the same model name. Review outstanding change requests. If a booking or a payment changes while a staff form is open, refresh and check the new details before continuing.
- **Pick-up requires full payment.** In **Manage payments**, record verified money received. Booking deposits and rental payments, less refunds, must cover the booked total including extras and fees. The security deposit held, less any releases, must cover the agreed deposit separately. A slip alone does not clear the balance. Even a shortfall of RM0.01 blocks Staff and Admin.
- **Super Admin exceptions** require checking **Override payment requirement**, typing a reason and recording pick-up. Staff can see who approved it, when, why and the two amounts still due at pick-up. The exception leaves the payment ledger unchanged. Availability, early pick-up and booking revision checks still apply. Check-in remains available regardless of payment.
- Only the Super Admin can manually lower a rental or security deposit below the suggested amounts in the calendar before pick-up. Automatic price changes for revised dates and car swaps still apply.
- The database enforces payment on new handovers, including writes from older deployments. Include `pickup_payment_overrides` in backups. Exception history is private to staff and is removed with the handover during permanent booking deletion.
- Under **Locations → Airport radius fee**, check the approximate points, then save a whole-RM rate. This single flat fee applies separately to each mapped stop strictly more than 5 km in a straight line from [Sandakan Airport’s CAAM reference point](https://aip.caam.gov.my/aip/eAIP/2026-02-24/html/eAIP/WM-AD-2.WBKS-en-MS.html). A return to the same outside pin incurs a second fee. Existing bookings keep their agreed charges when those stops stay unchanged.
- Blank disables the radius rate. Listed locations then retain individual fees and custom pins are limited to 5 km. Unmapped listed stops always use individual fees. Map pins require a car serving the airport and follow its opening hours. Check the meeting point and road access before confirming.
- Edit coordinates in **Locations** for precise meeting points. Starter area estimates come from [Sandakan City Centre](https://mapcarta.com/N11826475456), [Bandar Indah](https://www.wikidata.org/wiki/Q135030882) and [Harbour Mall](https://malaysia.worldplaces.me/places-in-sandakan/2396516-harbour-mall-sandakan.html). A name or address change needs explicit coordinates to continue using the radius.
- Leaflet loads [OpenStreetMap tiles](https://operations.osmfoundation.org/policies/tiles/) on demand. The search keeps unsent pins in tab memory. Reloading requires reselecting the stops. Saved requests contain coordinates and a meeting point for each custom pin. Google Maps links open only when clicked.
- Under **Locations**, enter customer service details to enable public phone, WhatsApp and email links. The dashboard reminds administrators when no contact method has been set up.
- Customers can always send a message at `/contact` and receive an enquiry reference. The dashboard links to open messages in **Enquiries** (`/admin/enquiries`). Staff can follow up manually and mark messages resolved or reopen them. Only Super Admin can permanently delete an enquiry. The form does not create a booking or send automatic replies. Pickup points and fees are listed at `/locations`.
- Use the status filters, exact reference search and Refresh button in the inbox. Rental requests do not send automatic notifications. The optional WhatsApp alert below applies to Contact enquiries only.

## Staff payment records

Open **Payments** or choose **Manage payments** on a confirmed, active or returned booking. The calendar also links to a booking’s payments. Existing bookings start with no recorded payments. Enter earlier receipts using the date the customer paid in Sabah.

- **Booking deposit** and **Rental payment** reduce the rental balance, including extras. Use **Rental refund** for money given back.
- At 24 hours before scheduled pickup in Sabah time, **all roles** lose the option to cancel a confirmed booking or refund the rental due. While the car awaits collection only a genuine rental overpayment can be refunded. Pending requests can still be withdrawn. Deposit returns and audited corrections remain available. Recording any of these entries does not transfer funds.
- **Security deposit** tracks refundable funds held separately. Use **Deposit return** when the customer gets that money back. Remaining security is marked due back after check-in or cancellation.
- Enter each transaction separately in RM, with up to two decimal places. Select its method and date. Use the optional note for a receipt reference. Never enter card details or credentials.
- As Super Admin, go to **Payments**, open a booking and choose **Payment history**. Click **Edit** beside the entry, change the amount, date or payment method, enter a reason, check the new balance and choose **Save changes**. The payment keeps its type, note and original recording time. The dashboard counts the payment on the corrected date in Sabah.
- As Super Admin, expand any booking in **Rental requests** or open it under **Payments**, then choose **Payment change history**. Edits show both sets of values. Deletions show the last saved amount, payment date and method, even when no active payments remain. Match the entry code to the payment row. Changes appear newest first, with the account name, username and time in Sabah. If people share a login, the record can identify only that account.
- Older changes identify the account by its stable ID. For older deletions the method comes from the last matching edit when available. Otherwise the panel shows **Not recorded**. The change history stays private and never appears on customer documents or WhatsApp messages.
- For a duplicate or an entry that should never have been recorded, choose **Delete**, enter a reason, review the updated figures and confirm **Delete payment**. The booking and other entries stay in place. Corrections do not move money. The system blocks a correction if the remaining payments would no longer cover a recorded refund or deposit return.
- Calendar edits retain payment history and recalculate balances. Reducing the price below the amount paid creates rental credit. Cancellation clears the rental charge and flags outstanding refunds. Recording or cancelling a booking does not transfer money.
- **Payments** shows totals across all bookings. Search and filters narrow the list only. The staff-only history is kept in the same database as bookings. Back up `booking_payments`, `booking_payment_edits`, `booking_payment_voids` and `booking_payment_change_details` together. The last table preserves the operator’s account details at the time of each new correction and the method for each deletion. Edits retain previous and new amounts, dates and methods. Both correction logs include the entry ID, booking reference, payment type, correction time and actor. Use the updated build to issue corrected receipts.
- New edits and deletions require a reason. The Super Admin sees the reason in the private change history. Older entries without a reason show **Not recorded**. Include `booking_payment_change_reasons` in backups.
- Staff can upload and view up to five **Payment slips** per booking under **Payments**. Choose a JPG, PNG or WebP image up to 3 MB, cropped to the transfer. Only Super Admin can remove a slip. Slips are stored privately in `booking_payment_slips` in the same database. Back up this table with the payment history. Deleting a whole booking removes its slips and correction history.
- Verify each transfer with the bank before recording it. Uploading a slip does not change any balance. A cancelled booking with a slip remains accessible under **Payments** even if no payment has been recorded.
- Use **Remind** on an unpaid or partially paid rental to review the WhatsApp draft. Check the recipient and balance, then choose **Open WhatsApp** and send it yourself. The app checks the balance and bank settings again before opening the chat.

## Finance & reports

Sign in as Admin or Super Admin and open **Finance & reports** at `/admin/reports`. It reads the same Turso records as Payments on the hosted preview. Any test payments already in that database count too.

- Select up to 366 days ending today or earlier. Daily and monthly totals use the payment date in Sabah. Booking deposits plus rental payments less rental refunds give net rental collections. Security deposits and returns appear separately.
- Use the detail tabs to check transactions, totals by period, payment method and individual car. Cars are grouped by their fleet ID using the vehicle assigned to the booking. Corrected entries move to their updated date, method and amount. Deleted entries drop out of the totals.
- **Current balances** always covers all bookings, even when viewing a previous month. It shows outstanding rent, security held and refunds still due today. Open **Balance due** to find a customer or prepare a WhatsApp reminder.
- **Excel** and **Export PDF** each read the database again and include the full period plus current balances. The search box filters the visible table only. Keep these files private as they contain customer names and booking references. They exclude slip images, notes and correction history.

## Request a booking deposit

1. In **Payments → Payment setup**, upload a reusable merchant QR from the bank, enter bank details or use both. Keep the complete white border in the PNG or JPG. Choose **Save payment details**. Test a sample image with your banking app to check the recipient. Use this form to replace or remove outdated details.
2. Confirm a booking, choose **Send via WhatsApp → Payment request** and enter a booking deposit in RM or choose **Full balance**. The refundable security deposit stays separate.
   - With a saved QR and valid customer number, choose **Request payment**. This copies the payment image to the clipboard and opens the booking’s WhatsApp number with the trip, requested amount, reference and any bank details already typed. Paste the image in the chat, check the recipient and amount, then tap **Send**. Click-to-chat cannot prefill a file. Customers enter the amount and reference when they pay.
   - If the browser blocks image copying, use **Save image** and **Open customer chat**, then attach the photo. **Share QR via WhatsApp** uses the device share menu to choose a contact manually. **Prepare PDF** is optional.
   - With only a bank account saved, **Request payment** opens the same customer’s chat with the bank transfer details. The app checks the booking and payment settings again before opening WhatsApp. If they changed, discard the copied image and reopen the booking.
3. Verify the transfer in your bank and record it under **Manage payments**. Sending a request never changes the ledger or verifies a transfer. Choose **Booking deposit** for an advance against rent. A payment entry unlocks invoice and receipt sharing. To request the rest after a partial payment, switch the document back to **Payment request**.

## Customer documents

- Open **Customer PDFs** on a booking or select it under **Payments**. Confirmed, active and returned bookings have an invoice for the current agreed rental, extras, payments and balance. The refundable security deposit is shown separately. The invoice number follows the booking reference, so send the new copy after changing the rental.
- A receipt includes the current payment history. The receipt number uses the booking ID and a revision that advances with each payment or correction. Receipts require at least one remaining entry. Share a new copy after a correction. Previously sent PDFs stay unchanged. Cancelled bookings with payments retain their receipt and refund history.
- Choose **Send via WhatsApp**. After a payment, the receipt is prepared automatically. Switching to **Invoice** prepares that PDF. Use **Share PDF** on a device that supports file sharing, select WhatsApp and verify the customer before sending. If the browser has no file sharing, **Download PDF** is available for manual attachment. Files prepared in this dialog expire after two minutes. No public document link is created. Keep downloaded documents private.
- Documents show the GM Car Rental brand and Kota Kinabalu, Sabah. No unverified company, tax, contact or bank details are printed. The server uses Noto fonts and [Nanum Gothic](https://github.com/google/fonts/tree/main/ofl/nanumgothic) for Korean text. Characters outside the available fonts are shown with their Unicode code points. The Noto fonts in `src/lib/server/pdf/fonts` were decompressed from Fontsource 6.0.0 Noto Sans (Latin regular and bold, Latin Extended regular), Noto Sans SC (Chinese Simplified regular) and Noto Sans Tamil (Tamil regular). Each font's license accompanies the files.

## Optional direct WhatsApp delivery

Leave the following server environment variables unset to keep direct sending disabled. To use an authorized Meta WhatsApp Business Platform sender, set secrets in the intended Vercel project environment and redeploy. Never use a public environment variable for a credential. Check the sender, messaging policy, customer consent and applicable costs before enabling.

- `GM_WHATSAPP_TOKEN` must allow WhatsApp Business messaging and media uploads for `GM_WHATSAPP_PHONE_ID` (the numeric sender phone ID). `GM_WHATSAPP_API_VERSION` defaults to `v27.0`.
- For each document type, configure a matching approved template using `GM_WHATSAPP_TEMPLATE_REQUEST`, `GM_WHATSAPP_TEMPLATE_INVOICE` or `GM_WHATSAPP_TEMPLATE_RECEIPT`. Each needs a document header and a single positional body variable `{{1}}` for the booking reference. Use the same approved language code in `GM_WHATSAPP_LANGUAGE` (default `en`). Without a template, staff must verify the customer messaged this business in the last 24 hours. The app does not monitor incoming chats.
- For QR images, use a separate approved image header template in `GM_WHATSAPP_TEMPLATE_QR` with the booking reference in `{{1}}`. Without this template the same 24-hour session check applies.
- **Send QR image via WhatsApp** or **Send PDF via WhatsApp** immediately uploads the selected file to Meta and submits a message to the number on the booking. Acceptance does not establish delivery. Check the customer conversation after an uncertain response. The app never retries automatically. It rejects reused attempt IDs and suppresses equivalent sends for two minutes unless the prior attempt failed definitively.
- Back up `payment_settings` and `whatsapp_sends` with the private rental database. These contain the saved merchant information and a send log with booking references, fingerprints, times, status and provider message IDs. Generated files are never published on the rental site.

## WhatsApp alerts for Contact enquiries

1. Configure the WhatsApp Business Cloud sender on the correct Vercel project and environment using the private `GM_WHATSAPP_TOKEN` and numeric `GM_WHATSAPP_PHONE_ID` above. Keep access tokens out of the browser, chat and Git.
2. In WhatsApp Manager, request approval of a dedicated body-only template with one positional variable, for example **GM Car Rental received enquiry {{1}}. Open Admin → Enquiries to read it and reply.** Use a sample reference such as `EN-123456ABCDEF`. Set `GM_WHATSAPP_TEMPLATE_ENQUIRY` to the approved template name, match `GM_WHATSAPP_LANGUAGE` to its language, then redeploy. Avoid changing the language of existing document templates.
3. In **Admin → Enquiries → WhatsApp alerts**, enter the consenting administrator’s WhatsApp number, separate from the sender. Select **Enable WhatsApp alerts** and save. An Admin or Super Admin can update it or turn alerts off. Public phone and WhatsApp settings are independent.
4. The app stores the enquiry before attempting the alert. With alerts enabled, missing configuration is shown as **Setup required**. New messages still reach the inbox. Old enquiries are never sent retroactively. When configured, each alert uses the reference alone. Customer names, numbers and messages stay out of the WhatsApp alert.
5. The inbox shows the latest attempt status on refresh. **Accepted** means Meta accepted the request. **Unconfirmed** means the result is unknown. Check the inbox directly in case of skipped, failed or interrupted alerts. A claimed send is never retried automatically. The private tables `enquiry_alert_settings` and `enquiry_alerts` store the preference and send outcomes. Deleting an enquiry removes its alert log.

## Verification

```sh
npm run lint
npm test
npm run build
npm run test:e2e
npm run test:journey
npm audit
```

Run the two browser suites in sequence after building. Each needs local Chrome and port 3197 and starts a production server with a fresh temporary database and random staff credentials. The journey suite follows a mobile customer from search through return and deposit release, checks the ledger and document downloads, then exercises stale handovers, rate changes, international phone numbers and cancelled bookings with proof of payment. Tests do not use your normal inbox. The legacy simulated checkout, accounts and management screens are redirected to the tracker or the protected inbox.
