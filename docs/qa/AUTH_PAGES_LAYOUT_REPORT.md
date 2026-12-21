# ClaimIt Auth Pages Viewport Layout Report (`AUTH_PAGES_LAYOUT_REPORT.md`)

**Date:** 2026-12-21  
**Modified Files:** `front/src/pages/Login.jsx`, `front/src/pages/Register.jsx`, `front/src/components/shared/SocialLoginButton.jsx`

---

## 1. Objective & Viewport Budget

- The sticky navbar (`<header>`) occupies `78px` (`pt-3` 12px + `62px` pill + `pb-1` 4px).
- On a standard `1280×720` laptop viewport, remaining above-the-fold height is `642px` (`690px` on `1366×768`).
- Goal: fit **100% of primary authentication content** (ClaimIt icon, heading, description, all form inputs, Password show/hide toggles, Remember Me / Forgot Password or Terms checkbox, submit button, `OR` divider, Google Sign-In button, account-switch link, and security caption) cleanly inside `100vh` with zero clipping or `overflow: hidden` hiding, while allowing the page footer to stay naturally below the fold.

---

## 2. Layout Optimizations Applied

### `Login.jsx`
- Replaced excessive vertical padding (`pt-10 pb-20 lg:pt-14 lg:pb-24`) with `min-h-[calc(100dvh-78px)] items-center py-3 sm:py-4 lg:py-4 2xl:py-6`.
- Adjusted header logo height (`h={38}`), heading scale (`text-2xl sm:text-[1.75rem] xl:text-[2rem]`), single-line subtitle (`max-w-md`), outer column spacing (`gap-3 sm:gap-3.5 xl:gap-4`), `AuthCard` padding (`px-5 py-5 sm:gap-3.5 sm:px-6 sm:py-5 xl:p-7`), input height (`h-10`), and full-width `Button` / `SocialLoginButton` (`size="default"`, `44px` height).

### `Register.jsx`
- Preserved a strict **single vertical column** (`max-w-md`) across all screen sizes: `Full Name` → `Email Address` → `Password` → `Confirm Password` → Terms & Privacy checkbox → `Create Account` button → `OR` divider → `Sign up with Google` button → `Already have an account? Log in`.
- Overrode `Section`'s default `lg:py-28` (`py-2 sm:py-2.5 lg:py-2.5 2xl:py-5`) and tuned surrounding gaps (`gap-2`, card `px-5 py-3.5 sm:px-6 sm:py-4`, form `gap-2`, logo `h={28}`, heading `text-[1.375rem] sm:text-2xl`, single-line `max-w-md` subtitle) while deferring airier jumps to `2xl:` (`>= 1536px`) so `1280×720` and `1366×768` fit completely above the fold with zero side-by-side field grids.
- Kept inputs comfortable (`h-10`, full `398.4px` width on desktop so `"Min. 8 chars (A-Z & 0-9)"` never clips behind the eye icon) and used `size="default"` (`44px` height) on both `Create Account` and `Sign up with Google` buttons.

### `SocialLoginButton.jsx`
- Added an optional `size = "lg"` prop so `Login.jsx` and `Register.jsx` can pass `size="md"` cleanly without altering Settings or other screens, and the Google Identity Services invisible overlay automatically matches via `ResizeObserver`.

### Design Identity & Themes Preserved
- Warm Ivory `#F3EEE8` / Deep Teal `#17645F` gradient canvases, frosted light/dark glass `AuthCard` styling, borders, transitions, accessibility labels, and focus rings remain unchanged.
