# ClaimIt Original Theme Backup (White + Blue Palette)

This folder preserves exact byte-for-byte `.orig` backups of all theme configuration, CSS, SVG assets, and page/component files modified during the Warm Ivory (`#F3EEE8`) + Deep Teal Green (`#17645F`) color theme update.

> **Do not delete or overwrite this folder.** Stored with `.orig` suffixes so ESLint, Vite, and Tailwind do not process backup copies during builds.

## Original Color Tokens

- **Light Canvas (`body`, `Hero.jsx`):** `#FFFFFF` (`bg-white`), alternating sections `bg-gray-50/40`
- **Dark Canvas & Surfaces (unchanged in new theme):**
  - `dark.bg`: `#000000`
  - `dark.surface`: `#0A0A0A`
  - `dark.elevated`: `#111111`
  - `dark.border`: `rgba(255,255,255,0.08)`
  - `dark.text`: `#FFFFFF`
  - `dark.muted`: `#B5B5B5`
  - `dark.subtle`: `#8A8A8A`
- **Original Brand Scale (`tailwind.config.js`):**
  - `25`: `#F5FBFD`
  - `50`: `#CAF0F8`
  - `100`: `#ADE8F4`
  - `200`: `#90E0EF`
  - `300`: `#48CAE4`
  - `400`: `#00B4D8` (dark-mode primary accent)
  - `500`: `#0096C7`
  - `600`: `#0077B6` (light-mode primary accent)
  - `700`: `#023E8A` (hover/deep accent)
  - `800`: `#0077B6`
  - `900`: `#0077B6`
- **Original Hardcoded Hex / RGBA Colors:**
  - `src/index.css`: `::selection` (`#ade8f4` / `#0077b6`), `:focus-visible` (`#0077b6`), `.liquid-glass-*` shadows/tints (`rgba(3, 4, 94, ...)`, `rgba(238, 248, 253, 0.94)`, `rgba(0, 119, 182, 0.18)`, `rgba(0, 180, 216, 0.12)`)
  - `src/components/shared/ClaimItLogo.jsx`: `#0077B6` (light), `#00B4D8` (dark), `rgba(0,119,182,0.10)`
  - `src/components/shared/ScoreRing.jsx`: `#0077B6` -> `#00B4D8`
  - `src/pages/Login.jsx` & `src/pages/Register.jsx`: `#e8f4fb` / `#f0f8ff` / `#ffffff` (light) and `#050d14` / `#060e18` / `#0A0A0A` (dark), `rgba(0,119,182,0.18)`, `rgba(0,180,216,0.14)`
  - `public/*.svg`: `#0077B6`

## Instant Rollback Instructions (PowerShell)

Run from `E:\ClaimIt AG\front`:

```powershell
$backupDir = "E:\ClaimIt AG\front\theme-backup-original"
Get-ChildItem -Path $backupDir -Recurse -Filter "*.orig" | ForEach-Object {
  $rel = $_.FullName.Substring($backupDir.Length + 1) -replace '\.orig$', ''
  $dest = Join-Path "E:\ClaimIt AG\front" $rel
  Copy-Item -Path $_.FullName -Destination $dest -Force
}
```

Then run `npm run build` in `E:\ClaimIt AG\front` to rebuild with the original White + Blue theme.
