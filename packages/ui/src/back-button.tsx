// The way back, above a page's title.
export function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="-ml-1.5 inline-flex min-h-11 cursor-pointer items-center gap-1 self-start pr-2 font-semibold"
    >
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="fill-none stroke-ink stroke-2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M15 5l-7 7 7 7" />
      </svg>
      Back
    </button>
  );
}
