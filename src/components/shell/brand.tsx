/** "Shinzo CRM" with the current company's name underneath (multi-company: one account per company). */
export function Brand({
  companyName,
  logoUrl,
  compact = false,
}: {
  companyName: string;
  logoUrl?: string | null;
  compact?: boolean;
}) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <ShinzoMark />
      {compact ? null : (
        <div className="max-w-44 min-w-0 leading-tight">
          <p className="font-semibold tracking-tight">Shinzo CRM</p>
          <p className="text-muted flex items-center gap-1.5 truncate text-xs">
            {logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- company logo from Settings, small and remote
              <img src={logoUrl} alt="" className="size-3.5 rounded-sm object-cover" />
            ) : null}
            <span className="truncate">{companyName}</span>
          </p>
        </div>
      )}
    </div>
  );
}

/** Four-colour pinwheel mark. */
export function ShinzoMark() {
  return (
    <span
      aria-hidden
      className="animate-scale-in bg-surface-2 grid size-9 shrink-0 grid-cols-2 gap-0.5 rounded-md p-1.5"
    >
      <span className="bg-mint rounded-tl-md rounded-br-sm" />
      <span className="bg-amber rounded-tr-md rounded-bl-sm" />
      <span className="bg-sky rounded-tr-sm rounded-bl-md" />
      <span className="bg-pink rounded-tl-sm rounded-br-md" />
    </span>
  );
}
