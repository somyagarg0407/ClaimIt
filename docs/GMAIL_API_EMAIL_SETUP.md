# ClaimIt — Gmail API Email Delivery Setup Guide (HTTPS / Render Free)

This guide explains how to configure **ClaimIt** to send transactional emails (Registration OTPs, Password Reset links, Email-Change OTPs, Scheduled Notifications, and Contact inquiries) using the **official Gmail API over HTTPS** from `claimit.india@gmail.com`.

> **Why Gmail API instead of Gmail SMTP?**  
> Render Free Web Services block outbound SMTP connections (ports `465` and `587`), causing `ETIMEDOUT` errors. The Gmail API uses standard outbound **HTTPS (port 443)**, which works reliably on Render Free.

> **Important Security Separation:**  
> Keep your **Gmail API OAuth credentials** (`GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`) **completely separate** from ClaimIt's **Google Sign-In** credential (`GOOGLE_CLIENT_ID` / `VITE_GOOGLE_CLIENT_ID`). Create a dedicated OAuth Client ID for Gmail API email sending.

---

## 1. Select or Create a Google Cloud Project

1. Sign in to [Google Cloud Console](https://console.cloud.google.com/) using the Google account that manages ClaimIt (`claimit.india@gmail.com` or your project admin account).
2. In the top project dropdown, select your ClaimIt project (or click **New Project**, name it e.g. `ClaimIt Mailer`, and click **Create**).

---

## 2. Enable the Gmail API

1. In the left sidebar, go to **APIs & Services → Library** (or search **"Gmail API"** in the top search bar).
2. Select **Gmail API** (by Google).
3. Click **Enable**.

---

## 3. Configure the OAuth Consent Screen

1. Go to **Google Auth Platform** (or **APIs & Services → OAuth consent screen**).
2. Click **Get Started** (if not yet configured):
   - **App name:** `ClaimIt Mailer` (or `ClaimIt`)
   - **User support email:** `claimit.india@gmail.com`
   - **Audience / User Type:** Select **External** (unless you have a paid Google Workspace organization and want **Internal**).
   - **Developer contact email:** `claimit.india@gmail.com`
   - Save and finish the initial setup.
3. Add the minimum required scope:
   - Go to **Data Access** (or **Scopes → Add or Remove Scopes**).
   - Manually add **only** this single scope:
     ```text
     https://www.googleapis.com/auth/gmail.send
     ```
   - Click **Update** and **Save**.
   - Do **not** add broader scopes like `gmail.readonly` or `mail.google.com`.
4. Add `claimit.india@gmail.com` as a Test User (required while in Testing mode):
   - Go to **Audience** (or **Test users**).
   - Under **Test users**, click **+ Add users** and add `claimit.india@gmail.com`.

---

## 4. Understand Testing Mode vs. Production Mode (Refresh Token Expiry)

Before generating your refresh token, understand Google's OAuth token lifetime rules:

| OAuth Publishing Status | Refresh Token Lifetime | Important Implications |
| :--- | :--- | :--- |
| **Testing** | **Expires after 7 days** | Any refresh token issued while the app is in **Testing** mode is automatically invalidated by Google after **7 days**, causing `GMAIL_REFRESH_TOKEN_INVALID` (`invalid_grant`) errors in production. **Do not rely on a Testing-mode token for permanent deployment.** |
| **Production** | **Long-lived** (no 7-day expiry) | Required for reliable production email delivery. Only `claimit.india@gmail.com` ever authorizes this client (end users never see this OAuth screen). |

### How to Configure for Reliable Production Use

1. Under **Google Auth Platform → Audience** (or **OAuth consent screen**), click **Publish App** to move the status from **Testing** to **In production**.
2. **Note on Google App Verification:** Because `https://www.googleapis.com/auth/gmail.send` is a sensitive/restricted Gmail scope, Google marks an unverified app with a warning screen (*"Google hasn't verified this app"*) for external users.
   - Since **only you** (`claimit.india@gmail.com`) authorize this OAuth client **once** to obtain the server's refresh token, you can either:
     - Click **Advanced → Go to ClaimIt Mailer (unsafe)** during that single one-time authorization as `claimit.india@gmail.com`, **or**
     - Submit the app for Google OAuth verification if you want the unverified-app warning removed.
   - End users of ClaimIt **never** interact with this OAuth client—they use your separate `GOOGLE_CLIENT_ID` for Google Sign-In.
3. Even in Production mode, a refresh token can still become invalid if:
   - You change the Google password for `claimit.india@gmail.com` (Google revokes Gmail-scoped tokens on password reset),
   - You manually revoke app access in Google Account Security settings,
   - The token is unused for 6 consecutive months, or
   - You generate more than 100 refresh tokens for the same client/account (older tokens get evicted).

---

## 5. Create a Dedicated OAuth 2.0 Web Application Client

1. Go to **Google Auth Platform → Clients** (or **APIs & Services → Credentials → Create Credentials → OAuth client ID**).
2. Choose **Application type:** `Web application`.
3. **Name:** `ClaimIt Gmail API Sender` (keep this clearly distinct from your Google Sign-In Web Client!).
4. Under **Authorized redirect URIs**, add the OAuth 2.0 Playground redirect URI (for the one-time setup step to obtain your refresh token):
   ```text
   https://developers.google.com/oauthplayground
   ```
   *(If you later remove OAuth Playground from Redirect URIs after obtaining your refresh token, existing refresh tokens keep working.)*
5. Click **Create**.
6. Copy and save securely (never commit to GitHub or share in chat):
   - **Client ID** → this will be your `GMAIL_CLIENT_ID`
   - **Client Secret** → this will be your `GMAIL_CLIENT_SECRET`

---

## 6. Obtain an Offline Refresh Token for `claimit.india@gmail.com`

You can use Google's official **OAuth 2.0 Playground** to exchange a one-time authorization code for an offline `refresh_token`:

1. Ensure the OAuth Consent Screen is already published to **In production** (or at minimum has `claimit.india@gmail.com` under Test Users if you are only doing a short-lived test).
2. Open [https://developers.google.com/oauthplayground/](https://developers.google.com/oauthplayground/).
3. Click the **gear icon (OAuth 2.0 configuration)** in the top-right corner:
   - **OAuth flow:** `Server-side`
   - **Access type:** `Offline`
   - Check **Use your own OAuth credentials**
   - Enter your **OAuth Client ID** (`GMAIL_CLIENT_ID`)
   - Enter your **OAuth Client secret** (`GMAIL_CLIENT_SECRET`)
   - Close the settings popover.
4. In **Step 1 — Select & authorize APIs** (left panel):
   - Paste the scope into the **Input your own scopes** box:
     ```text
     https://www.googleapis.com/auth/gmail.send
     ```
   - Click **Authorize APIs**.
5. **Sign in and verify the account carefully:**
   - Sign in **strictly** with **`claimit.india@gmail.com`**.
   - Check the top-right email address on the Google consent screen to verify it is `claimit.india@gmail.com` (not a personal Gmail account).
   - If you see *"Google hasn't verified this app"*, click **Advanced → Go to ClaimIt Mailer (unsafe)** (only if you are sure you are authorizing your own Google Cloud project!).
   - Confirm the permission requested is only **Send email on your behalf** (`gmail.send`), and click **Continue / Allow**.
6. In **Step 2 — Exchange authorization code for tokens**:
   - You will see an **Authorization code** pre-filled.
   - Click **Exchange authorization code for tokens**.
   - Copy the **Refresh token** value (usually starts with `1//...`) → this will be your `GMAIL_REFRESH_TOKEN`.

### Verify the Authenticated Gmail Account

Before deploying, confirm `claimit.india@gmail.com` is the account linked:
- Visit [https://myaccount.google.com/permissions](https://myaccount.google.com/permissions) while signed in as `claimit.india@gmail.com`.
- Confirm **ClaimIt Mailer** appears under **Third-party apps & services** with access **Send email on your behalf**.
- Never commit `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, or `GMAIL_REFRESH_TOKEN` to GitHub or paste them into chat.

---

## 7. Local Development Setup (`ClaimIt Test` / `localhost`)

ClaimIt uses the **exact same Gmail API provider** (`back/src/services/providers/gmailEmail.provider.js`) in both local development and Render production—no code changes are required when switching environments, only environment variables differ.

1. In your local backend folder (e.g., `ClaimIt Test/back/.env` — never committed to GitHub or overwritten by updates), keep `CLIENT_URL=http://localhost:5173` and replace any legacy `SMTP_*` variables with:

```env
CLIENT_URL=http://localhost:5173
GMAIL_SENDER_EMAIL=claimit.india@gmail.com
GMAIL_CLIENT_ID=<your_gmail_oauth_web_client_id>
GMAIL_CLIENT_SECRET=<your_gmail_oauth_client_secret>
GMAIL_REFRESH_TOKEN=<your_gmail_oauth_refresh_token>
EMAIL_TIMEOUT_MS=10000
EMAIL_FROM=claimit.india@gmail.com
EMAIL_FROM_NAME=ClaimIt
CONTACT_TO_EMAIL=claimit.india@gmail.com
```

2. Keep `GOOGLE_CLIENT_ID` (for local Google Sign-In) separate and unchanged.
3. If Gmail API variables are missing or still placeholders in local development, the backend starts with a safe warning and email endpoints fail closed with `503 EMAIL_NOT_CONFIGURED` instead of crashing the server.
4. Start the local backend (`npm run dev` or `npm start`) and frontend (`npm run dev`), then verify:
   - Controlled real-recipient test from `ClaimIt Test/back/`:
     ```bash
     node src/scripts/testEmailDelivery.js --to your-test-recipient@example.com
     ```
   - End-to-end local flows on `http://localhost:5173`: manual registration OTP, forgot-password email (links resolve to `http://localhost:5173/reset-password?...`), notification emails, and contact form submission.

---

## 8. Production Deployment Setup (Render Free)

The exact same implementation runs on Render without SMTP or Render-specific code:

1. Open your **Render Dashboard** → select your **ClaimIt Backend Web Service**.
2. Go to **Environment**.
3. Remove (or leave unused) the old SMTP variables (`EMAIL_PROVIDER`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_TIMEOUT_MS`).
4. Add or update these **Environment Variables** (keep `CLIENT_URL` and `ALLOWED_ORIGINS` set to your Cloudflare Pages `https://` origin):

   | Key | Value |
   | :--- | :--- |
   | `GMAIL_SENDER_EMAIL` | `claimit.india@gmail.com` |
   | `GMAIL_CLIENT_ID` | Your Gmail API OAuth 2.0 Web Client ID |
   | `GMAIL_CLIENT_SECRET` | Your Gmail API OAuth 2.0 Client Secret |
   | `GMAIL_REFRESH_TOKEN` | Your Gmail API OAuth 2.0 Offline Refresh Token |
   | `EMAIL_TIMEOUT_MS` | `10000` |
   | `EMAIL_FROM` | `claimit.india@gmail.com` |
   | `EMAIL_FROM_NAME` | `ClaimIt` |
   | `CONTACT_TO_EMAIL` | `claimit.india@gmail.com` |

5. Verify `GOOGLE_CLIENT_ID` (for user Google Sign-In) is still present and unchanged.
6. Confirm the Render Build Command (`npm ci` or `npm install`) and Start Command (`npm start`).
7. Click **Save Changes** and let Render redeploy the service.
8. Check Render logs on startup—ensure there are no `Gmail API email credentials are not configured` or `Legacy SMTP_*` warnings—and test manual registration OTP, forgot-password, contact form, and Google Sign-In on the deployed site.
