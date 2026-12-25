/** A lens over lines of text. The lines that it covers are the ones that matter. */
export function BrandMark({ className }: { readonly className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className}>
      <g strokeLinecap="round" strokeWidth="2">
        <path className="stroke-muted-foreground/45" d="M2.5 9h4M2.5 14.5h2.5M2.5 20h4M25.5 9h4" />
        <circle className="fill-card stroke-primary" cx="16" cy="14.5" r="9.5" />
        <path className="stroke-highlight-line" d="M11.5 11.5h9" />
        <path className="stroke-primary" d="M11.5 15h9M11.5 18.5h5.5" />
        <path className="stroke-primary" strokeWidth="3" d="m23.3 21.8 5 5" />
      </g>
    </svg>
  );
}
