import { Heart } from "lucide-react";

export function Footer() {
  return (
    <footer className="border-border text-muted border-t px-4 py-4 text-center text-xs sm:px-6">
      <p className="inline-flex items-center gap-1.5">
        Developed by <span className="text-text font-semibold">Shinzo Solutions</span>
        <Heart aria-hidden className="animate-float fill-pink text-pink size-3.5" />
      </p>
    </footer>
  );
}
