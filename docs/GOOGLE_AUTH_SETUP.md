# ClaimIt — Google OAuth Setup Guide

This guide explains how to configure **Google Sign-In / Google Sign-Up** for ClaimIt using **Google Identity Services (GIS)** (ID token flow on the frontend + `google-auth-library` verification on the backend).

---

## 1. Google Cloud Console Setup

1. **Create or select a Google Cloud project**
   - Go to [Google Cloud Console](https://console.cloud.google.com/).
   - Create a new project (e.g., `ClaimIt`) or select an existing project.

2. **Configure the OAuth consent screen**
   - Navigate to **APIs & Services → OAuth consent screen** (or **Google Auth platform → Branding / Audience**).
   - Select **External** user type (unless restricting to an internal Google Workspace org).
   - Set **App name** to `ClaimIt`.
   - Enter your **User support email** and **Developer contact information**.
   - Add your **Authorized domains** (when deploying to production, add your verified production root domain here; localhost does not require an authorized domain).
   - Scopes: Default non-sensitive scopes (`openid`, `email`, `profile`) are sufficient for Google Identity Services Sign-In.
   - If the app is in **Testing** publishing status, add test Google email addresses under **Test users** (or publish to **Production** when ready for public users).

3. **Create an OAuth 2.0 Client ID**
   - Navigate to **APIs & Services → Credentials → Create Credentials → OAuth client ID**.
   - Choose **Application type: Web application**.
   - Name it (e.g., `ClaimIt Web Client`).

4. **Configure Authorized JavaScript Origins**
   - Under **Authorized JavaScript origins**, add:
     - Local Vite development origin:
       ```text
       http://localhost:5173
       ```
     - (Optional if you access localhost via `127.0.0.1`)
       ```text
       http://127.0.0.1:5173
       ```
     - Your deployed production frontend origin (replace with your actual deployed HTTPS frontend URL when deploying; do not include a trailing slash or path).
   - Leave **Authorized redirect URIs** empty unless another flow requires it—GIS ID token popup verification uses **Authorized JavaScript origins**.

5. **Copy the Client ID**
   - Copy the generated **Client ID** (looks like `1234567890-xxxxxxxxxxxxxxxx.apps.googleusercontent.com`).
   - **Never place a Google Client Secret in the frontend.** The ID token verification flow only uses the public Client ID on both frontend and backend.

---

## 2. Environment Variables

Both the backend and frontend **must** use the **exact same** Google OAuth Web Client ID.

### Backend (`back/.env`)

Copy `back/.env.example` to `back/.env` (if not already present) and set:

```env
PORT=5000
MONGO_URI=<your_mongodb_connection_string>
JWT_SECRET=<your_jwt_secret>
CLIENT_URL=http://localhost:5173
GOOGLE_CLIENT_ID=<your-google-web-client-id>.apps.googleusercontent.com
```

### Frontend (`front/.env`)

Copy `front/.env.example` to `front/.env` and set:

```env
VITE_API_URL=http://localhost:5000/api
VITE_GOOGLE_CLIENT_ID=<your-google-web-client-id>.apps.googleusercontent.com
```

> **Note:** After modifying `front/.env`, restart the Vite dev server so `import.meta.env.VITE_GOOGLE_CLIENT_ID` is reloaded. If `VITE_GOOGLE_CLIENT_ID` or `GOOGLE_CLIENT_ID` is missing, ClaimIt explicitly displays a configuration error instead of silently bypassing authentication.

---

## 3. Architecture Summary

1. User clicks **Continue with Google** (Login) or **Sign up with Google** (Register).
2. Google Identity Services opens Google's official account selection popup and returns a signed **Google ID token (`credential`)**.
3. The frontend sends `{ "credential": "<token>" }` to `POST /api/auth/google`.
4. The backend verifies the token signature, audience (`GOOGLE_CLIENT_ID`), issuer (`accounts.google.com` / `https://accounts.google.com`), expiration, and `email_verified === true` via `google-auth-library`.
5. The backend resolves the user safely:
   - Existing `googleId` → signs in.
   - Existing verified `email` with no `googleId` → links `googleId`, sets `authProvider: "both"`, marks `emailVerified: true`, and preserves the original account ID and profile data.
   - Existing `email` already linked to a *different* `googleId` → rejects with `409 Conflict` (never overwrites).
   - No matching user → creates a new Google account (`authProvider: "google"`, `emailVerified: true`, no fake password).
6. The backend returns the standard ClaimIt `{ success, message, user, token }` JWT payload.
7. The frontend stores the ClaimIt JWT in `localStorage` (`claimit_token`), updates `AuthContext`, and navigates to the authenticated destination.
