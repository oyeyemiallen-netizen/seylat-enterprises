# SEYLAT email notifications: setup and go-live

The email system lives in `functions/` and runs as Firebase Cloud Functions in **europe-west3**
(the same region as the app's Firestore database). Emails are sent through **Resend**.
Nothing is sent until you finish the steps below and switch sending on.

## What sends what

| Trigger (database change) | Customer email | Admin email |
|---|---|---|
| Customer profile created (registration) | Welcome to Seylat Enterprises! | – |
| Order created | Your Order Has Been Received – Order #… | NEW ORDER RECEIVED – #… |
| Order status → Confirmed / Processing / Ready | Update on Your Seylat Enterprises Order – #… | – |
| Order status → Out for delivery | Your Order Is on Its Way – #… | – |
| Order status → Delivered | Your Order Has Been Delivered – #… | – |
| Order status → Cancelled | Your Order Has Been Cancelled – #… | ORDER CANCELLED – #… |
| Payment marked **Paid** by staff (with transaction reference) | Payment Received – Order #… | PAYMENT RECEIVED – ORDER #… |
| Product stock falls to its low-stock threshold | – | LOW STOCK ALERT – product |
| Product stock reaches 0 | – | OUT OF STOCK – product |
| Every day 8:00 pm (Lagos), if the owner switched it on | – | DAILY BUSINESS SUMMARY |

**Who receives the admin emails:** the owner always. Admins are included if their account has
the matching permission (Orders for order and payment emails; Inventory or Products for stock
alerts). The email used is the one on their staff account. Anything in `ADMIN_ALERT_EMAILS` is
added too. The daily summary goes to the owner only.

**Customers without an email address** (phone-only accounts) get no email. Each skipped email is
logged as "No address".

## One-time setup (you do these: they involve your accounts, billing and DNS)

1. **Upgrade Firebase to Blaze.** Cloud Functions need the pay-as-you-go plan, which includes a
   free monthly allowance. Go to Firebase console → ⚙ → Usage and billing → Modify plan.
2. **Create a Resend account** at resend.com, then **add your domain** under Domains. Resend shows
   the DNS records to add at your domain registrar:
   - **SPF**: a TXT record (on the `send` subdomain).
   - **DKIM**: a TXT record such as `resend._domainkey`.
   - **DMARC** (recommended): a TXT record at `_dmarc.your-domain` with
     `v=DMARC1; p=none; rua=mailto:dmarc@your-domain`. Tighten `p=none` to `p=quarantine` once
     emails are delivering well.
   Wait until Resend shows the domain as **Verified**.
3. **Create a Resend API key** with "Sending access" only.
4. **Install the Firebase CLI and log in** (in a terminal, in this folder):
   ```
   npm install -g firebase-tools
   firebase login
   ```
5. **Store the API key as a secret.** The CLI asks for it, so it never lands in a file or the web app:
   ```
   firebase functions:secrets:set RESEND_API_KEY
   ```
6. **Fill in the settings:** copy `functions/.env.example` to `functions/.env`, then set
   `EMAIL_FROM` and `APP_URL` to your domain. Leave `EMAIL_SENDING_ENABLED=false` for now.
7. **Check the store contact details** in the admin dashboard → Settings. The email footer shows
   the store phone, email and address saved there. The starter values that came with the app look
   like placeholders, so replace them with your real details or clear them.

## Deploy

```
npm --prefix functions install
npm --prefix functions run build
firebase deploy --only functions,firestore:rules
```

The rules deploy adds two things: customers may change their own promotional-email preference,
and only the owner may read the email log.

## Test safely, then go live

1. In `functions/.env`, set `EMAIL_SENDING_ENABLED=true` and `EMAIL_TEST_RECIPIENT=` your own
   inbox. Redeploy. Every email now goes to you only, whoever it was meant for.
2. Using a test customer account, place an order, accept it, mark it paid (with a reference),
   dispatch it and deliver it. Cancel a second test order. Check each email in your inbox, and the
   log under admin → Settings → Email notifications.
3. Clear `EMAIL_TEST_RECIPIENT` and redeploy. Emails now go to the real recipients.

## Safety built in

- **Credentials:** the Resend key is a Secret Manager secret, used only by the server; the web
  app never sees it. Passwords and sign-in details are never put in any email.
- **Duplicates:** each email has a fixed id (for example "order X, customer, delivered"). The id is
  claimed in `mailLog` before sending and is passed to Resend as an idempotency key, so a repeated
  trigger cannot send twice.
- **Wrong or missing data:** an email is held back (status "Blocked" in the log) if any required
  value is missing, if the totals don't add up, or if unfilled text such as "undefined" would appear.
- **Retries:** temporary failures (network errors, rate limits, provider outages) are retried 3
  times straight away, then every 30 minutes, up to 6 attempts in total. Permanent errors
  (bad address, unverified domain) are logged and not retried.
- **Log:** every email is written to the `mailLog` collection with status sent, failed, blocked,
  skipped or not sent (switched off), plus its recipient, attempts and the last error. The owner
  sees the latest 50 entries under Settings.

## Developer commands

```
npm --prefix functions test       # 25 automated checks (fake database, fake email service)
npm --prefix functions run preview  # renders every template to functions/email-previews/
```
