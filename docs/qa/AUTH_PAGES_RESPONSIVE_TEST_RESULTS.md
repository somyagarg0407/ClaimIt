# ClaimIt Auth Pages Responsive & Viewport Test Results (`AUTH_PAGES_RESPONSIVE_TEST_RESULTS.md`)

**Date:** 2026-12-21  
**Tested URL:** Vite production preview (`http://127.0.0.1:4175`)  
**Tooling:** Headless browser automation measuring element `boundingBox()` coordinates across all 7 requested viewports without hiding vertical overflow (`overflow-x-hidden` only; zero vertical clipping).

---

## 1. Viewport Fit Matrix (All 14 Viewport-Page Checks — 100% PASS)

Every viewport verified in Dark Mode with **zero console errors**, **zero horizontal overflow**, **strict single-column vertical stacking**, and **full-width `44px` Primary & Google buttons**:

| Category | Viewport | Page | Form / Button Width | Primary & Google Button Height | Security Footer Bottom (px) | Fits <= `100vh`? |
| --- | --- | --- | --- | --- | --- | --- |
| Laptop | `1280×720` | `/login` | `390.4px` | `44px` / `44px` | `677.74` | **YES (`-42.26px` headroom)** |
| Laptop | `1280×720` | `/register` | `398.4px` | `44px` / `44px` | `700.74` | **YES (`-19.26px` headroom)** |
| Desktop | `1366×768` | `/login` | `390.4px` | `44px` / `44px` | `701.74` | **YES (`-66.26px` headroom)** |
| Desktop | `1366×768` | `/register` | `398.4px` | `44px` / `44px` | `724.74` | **YES (`-43.26px` headroom)** |
| Desktop | `1440×900` | `/login` | `390.4px` | `44px` / `44px` | `767.74` | **YES (`-132.26px` headroom)** |
| Desktop | `1440×900` | `/register` | `398.4px` | `44px` / `44px` | `790.74` | **YES (`-109.26px` headroom)** |
| Desktop | `1920×1080` | `/login` | `390.4px` | `44px` / `44px` | `857.74` | **YES (`-222.26px` headroom)** |
| Desktop | `1920×1080` | `/register` | `398.4px` | `44px` / `44px` | `910.74` | **YES (`-169.26px` headroom)** |
| Mobile | `360×800` | `/login` | `255.2px` | `44px` / `44px` | `710.30` | **YES (`-89.70px` headroom)** |
| Mobile | `360×800` | `/register` | `255.2px` | `44px` / `44px` | `758.05` | **YES (`-41.95px` headroom)** |
| Mobile | `390×844` | `/login` | `285.6px` | `44px` / `44px` | `724.30` | **YES (`-119.70px` headroom)** |
| Mobile | `390×844` | `/register` | `285.6px` | `44px` / `44px` | `772.05` | **YES (`-71.95px` headroom)** |
| Mobile | `412×915` | `/login` | `307.2px` | `44px` / `44px` | `759.90` | **YES (`-155.10px` headroom)** |
| Mobile | `412×915` | `/register` | `307.2px` | `44px` / `44px` | `807.65` | **YES (`-107.35px` headroom)** |

---

## 2. Single-Column & Visual Ergonomics Verification

- **Register Single Vertical Column (`1280×720`):** `Full Name` (`y=227.94..267.94`), `Email Address` (`y=297.94..337.94`), `Password` (`y=367.94..407.94`), and `Confirm Password` (`y=437.94..477.94`) all share `x=433.2, w=398.4, h=40` with consistent `30px` spacing.
- **Placeholder & Eye-Icon Clearance:** On desktop (`398.4px` field width) and mobile (`255.2px`+ field width), `"Min. 8 chars (A-Z & 0-9)"` renders completely without clipping behind the password toggle icon.
- **Button Visual Balance:** Both Primary CTA (`Continue` / `Create Account`) and Google CTA (`Continue with Google` / `Sign up with Google`) render at identical full form width and `44px` (`h-11`, `size="default"`) height, stacked vertically across `OR`.
