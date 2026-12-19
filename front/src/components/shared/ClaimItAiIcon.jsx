/**
 * Minimal geometric ClaimIt AI symbol — echoes ClaimIt's open-C aperture geometry
 * with a centered focal node and precision pointer, avoiding generic sparkle clichés.
 */
function ClaimItAiIcon({ className = "h-4 w-4", strokeWidth = 1.9, ...props }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <path d="M18.2 7.2a8.2 8.2 0 1 0 0 9.6" />
      <circle cx="12" cy="12" r="2.1" fill="currentColor" stroke="none" />
      <path d="M16.5 12H21" />
    </svg>
  );
}

export { ClaimItAiIcon };
