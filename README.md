# GM Car Rental · Kota Kinabalu, Sabah

> **Vercel design preview** uses sample details. Only the current browser tab can track and withdraw a test request. No live rentals, staff sign-in or payment processing. The complete application described below is at commit 7ec49de.

The customer website and staff request inbox run together in [frontend](frontend/README.md). The original PHP, Nginx and Compose files are incomplete prototype material. They are outside the running request flow.

## Try it locally

The current Mac preview uses [the customer site](http://127.0.0.1:3195), [request tracking](http://127.0.0.1:3195/request-status) and [staff sign-in](http://127.0.0.1:3195/admin/login). If it is stopped, use the startup instructions in [frontend/README.md](frontend/README.md).

1. Choose pickup and return points and dates. Use sample details to request a car.
2. Save the reference. The request is pending, with no automatic payment or confirmation.
3. In the staff inbox, review the dates, contact details, estimate, extras and notes. Use **Confirm** or **Decline**, then contact the customer directly. Cancel a confirmed booking from **Manage booking** to release that car.
4. Customers can check their trip and estimate, print the summary or withdraw a pending request using the reference and matching phone number.
5. Open the [schedule](http://127.0.0.1:3195/admin/dashboard) for upcoming and overdue handovers. In the request, select **Check out** at pickup and **Check in** at return. Enter the odometer reading, fuel percentage and condition notes at each handover.
6. Use [Fleet](http://127.0.0.1:3195/admin/vehicles) to block service appointments and offline bookings. A block cannot overlap another block or a reserved rental.

## Before public launch

- Replace the [illustrative catalogue](frontend/src/lib/catalogue.ts) and [vehicle pictures](frontend/public/fleet) with the actual vehicles, prices, deposits, extras, hours and pickup points. Give each physical car a distinct permanent ID.
- Verify the business contact details and rental conditions. Confirm how taxes, deposits, insurance, cancellation, late returns and data retention should work. Review the site copy, including the sample notices. No taxes or one-way fees are added by the estimator.
- Set separate production credentials and persistent storage as described in [the setup guide](frontend/README.md). Check that someone monitors the inbox and calls or emails renters. Automated messages and online payments are off.
- Test a request through confirmation and cancellation on a private deployment. Enable search indexing in `frontend/src/app/layout.tsx` for launch. Keep staff pages private.
