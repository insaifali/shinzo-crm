"use client";

/** Generic error screen. Never shows stack traces or server details (OWASP A10). */
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main id="main" className="mx-auto max-w-md px-4 py-24 text-center">
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="text-muted mt-2">
        Please try again. If it keeps happening, share this reference with support.
      </p>
      {error.digest ? <p className="num text-muted mt-3 text-xs">Ref: {error.digest}</p> : null}
      <button
        type="button"
        onClick={reset}
        className="press bg-accent text-accent-on mt-6 min-h-11 rounded-md px-4 text-sm font-medium hover:opacity-90"
      >
        Try again
      </button>
    </main>
  );
}
