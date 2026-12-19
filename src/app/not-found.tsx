import Link from "next/link";

export default function NotFound() {
  return (
    <main id="main" className="mx-auto max-w-md px-4 py-24 text-center">
      <h1 className="text-xl font-semibold">Page not found</h1>
      <p className="text-muted mt-2">It may have moved, or you may not have access to it.</p>
      <Link href="/" className="text-accent mt-6 inline-block underline underline-offset-4">
        Go home
      </Link>
    </main>
  );
}
