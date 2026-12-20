"use client";
import { Button, ErrorState } from "@/components/ui";
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main id="main" className="mx-auto max-w-md p-6 py-24">
      <ErrorState message="Please try again. If this continues, share the reference with support.">
        {error.digest && <p className="num text-muted text-xs">Ref. {error.digest}</p>}
        <Button onClick={reset}>Try again</Button>
      </ErrorState>
    </main>
  );
}
