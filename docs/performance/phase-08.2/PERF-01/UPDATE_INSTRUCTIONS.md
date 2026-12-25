# UPDATE INSTRUCTIONS — PHASE 08.2 / PERF-01

Extract `CLAIMIT_PHASE08_2_PERF01_UPDATE.zip` into `E:\ClaimIt Test`, preserving relative paths. Do **not** modify `.env` files.

## Files Included (36 files)
- `front/vite.config.js`
- `front/src/App.jsx`
- `front/src/lib/motionFeatures.js`
- `front/src/context/ToastContext.jsx`
- `front/src/components/ai/chat/ChatMessageCard.jsx`
- `front/src/components/eligibility/SmartRecommendationsSection.jsx`
- `front/src/components/layout/Navbar.jsx`
- `front/src/components/layout/NavigationDrawer.jsx`
- `front/src/components/sections/AskAiShowcase.jsx`
- `front/src/components/sections/CTA.jsx`
- `front/src/components/sections/DiscoveryShowcase.jsx`
- `front/src/components/sections/EligibilityShowcase.jsx`
- `front/src/components/sections/Features.jsx`
- `front/src/components/sections/Hero.jsx`
- `front/src/components/sections/HowItWorks.jsx`
- `front/src/components/sections/PopularSchemes.jsx`
- `front/src/components/sections/ProductIntro.jsx`
- `front/src/components/sections/TrackingShowcase.jsx`
- `front/src/components/sections/TrustTransparency.jsx`
- `front/src/components/shared/EligibilityDashboard.jsx`
- `front/src/components/shared/FilterPanel.jsx`
- `front/src/components/shared/ScoreRing.jsx`
- `front/src/components/ui/Accordion.jsx`
- `front/src/components/ui/Dialog.jsx`
- `front/src/components/ui/SegmentedControl.jsx`
- `front/src/components/ui/Switch.jsx`
- `front/src/components/ui/Tooltip.jsx`
- `front/src/pages/About.jsx`
- `front/src/pages/Contact.jsx`
- `front/src/pages/CookiePolicy.jsx`
- `front/src/pages/HowItWorksPage.jsx`
- `front/src/pages/MySchemes.jsx`
- `front/src/pages/PrivacyPolicy.jsx`
- `front/src/pages/TermsOfService.jsx`
- `docs/performance/phase-08.2/PERF-01/PERF-01_REPORT.md`
- `docs/performance/phase-08.2/PERF-01/UPDATE_INSTRUCTIONS.md`

## Verification in `ClaimIt Test`
1. `cd front && npm run lint && npm run build`
2. `node src/lib/authHelpers.test.mjs && node src/lib/mobileApiAndAuth.test.mjs && node src/lib/schemeRecommendations.test.mjs`
3. Start `npm run preview` or `npm run dev` and confirm animations/toasts/`MySchemes` layout transitions work with zero console errors.
