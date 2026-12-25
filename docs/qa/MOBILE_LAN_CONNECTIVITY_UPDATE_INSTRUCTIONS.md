# UPDATE INSTRUCTIONS — MOBILE / LAN CONNECTIVITY FIX

Extract `CLAIMIT_MOBILE_LAN_CONNECTIVITY_FIX.zip` into `E:\ClaimIt Test`, preserving relative paths. Do **not** overwrite or modify `.env` files.

## 1. Files Included

- `front/vite.config.js`
- `back/src/config/securityHeaders.config.js`
- `back/src/scripts/securityHeadersAndCsp.test.js`
- `back/src/scripts/mobileCorsAndHealth.test.js`
- `front/src/lib/mobileApiAndAuth.test.mjs`
- `docs/qa/MOBILE_LAN_CONNECTIVITY_FIX_REPORT.md`
- `docs/qa/MOBILE_LAN_CONNECTIVITY_UPDATE_INSTRUCTIONS.md`

## 2. Applying & Testing in `E:\ClaimIt Test`

1. Extract `CLAIMIT_MOBILE_LAN_CONNECTIVITY_FIX.zip` into `E:\ClaimIt Test`.
2. Verify frontend checks (`cd E:\ClaimIt Test\front`):
   ```powershell
   npm run lint
   npm run build
   node src/lib/authHelpers.test.mjs
   node src/lib/mobileApiAndAuth.test.mjs
   node src/lib/schemeRecommendations.test.mjs
   node src/lib/notificationHelpers.test.mjs
   ```
3. Verify backend checks (`cd E:\ClaimIt Test\back`):
   ```powershell
   npm run test:security-headers
   node src/scripts/mobileCorsAndHealth.test.js
   npm test
   ```
4. Manual LAN & Desktop Browser Verification:
   - Start backend (`npm run dev` in `back/`) and frontend (`npm run dev` in `front/`).
   - On desktop (`http://localhost:5173`), confirm login, Discover, Saved Schemes, Profile, and Notifications continue working without console errors.
   - On mobile/LAN browser (`http://172.26.83.162:5173` or your machine's LAN IP), confirm zero CSP `connect-src` or CORS errors in DevTools/remote inspector across login, registration, profile, Discover schemes, saved schemes, and notifications.
   - Confirm Google Sign-In continues displaying the HTTPS/localhost requirement notice on HTTP LAN origins rather than weakening OAuth security.
