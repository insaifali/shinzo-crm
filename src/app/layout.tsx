import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { headers } from "next/headers";
import { Footer } from "@/components/shell/footer";
import { requireContext } from "@/server/auth/context";
import { AppError } from "@/server/errors";
import { readOrganizationSetting } from "@/server/settings";
import "./globals.css";
async function branding() {
  if (
    !process.env.CLERK_SECRET_KEY ||
    !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ||
    !process.env.DATABASE_URL
  )
    return [];
  try {
    const ctx = await requireContext();
    return await Promise.all(
      ["brand.accent", "brand.default_theme", "brand.animations"].map((k) =>
        readOrganizationSetting(ctx.organizationId, k),
      ),
    );
  } catch (e) {
    if (e instanceof AppError) return [];
    throw e;
  }
}

const appName = process.env.NEXT_PUBLIC_APP_NAME || "Shinzo CRM";

export const metadata: Metadata = {
  title: { default: appName, template: `%s · ${appName}` },
  description: "Shinzo CRM — customer relationship management",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f4f7" },
    { media: "(prefers-color-scheme: dark)", color: "#17191f" },
  ],
};

// Applies a saved light/dark choice before paint (no flash). Uses the CSP nonce.
const themeScript = `try{var d=document.documentElement,t=localStorage.getItem("theme");if(t==="light"||t==="dark")d.dataset.theme=t;var a=localStorage.getItem("accent-preview");if(!d.dataset.accent&&/^(mint|sky|violet|pink|amber|coral)$/.test(a||""))d.dataset.accent=a}catch(e){}`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [accent, theme, motion] = await branding();
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html
      lang="en"
      data-accent={accent}
      data-theme={theme}
      data-motion={motion}
      className={`${GeistSans.variable} ${GeistMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* Static constant, never user content — allowed exception to the no-raw-HTML rule. */}
        {/* eslint-disable-next-line react/no-danger */}
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="bg-bg text-text min-h-dvh antialiased">
        <a
          href="#main"
          className="focus:bg-surface sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:px-3 focus:py-3"
        >
          Skip to content
        </a>
        <div className="flex-1">
          {process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY ? (
            <ClerkProvider
              nonce={nonce}
              dynamic
              signInUrl="/sign-in"
              signUpUrl="/sign-up"
              signInFallbackRedirectUrl="/account"
              signUpFallbackRedirectUrl="/account"
              afterSignOutUrl="/"
            >
              {children}
            </ClerkProvider>
          ) : (
            children
          )}
        </div>
        <Footer />
      </body>
    </html>
  );
}
