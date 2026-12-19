import { SignUp } from "@clerk/nextjs";
import { Brand } from "@/components/shell/brand";
import { configurationStatus } from "@/server/env";
export default function Page() {
  return (
    <main
      id="main"
      className="animate-fade-up mx-auto grid min-h-[85dvh] max-w-md content-center justify-items-center gap-6 p-4"
    >
      <Brand companyName="Company access" />
      {configurationStatus().auth ? (
        <SignUp routing="path" path="/sign-up" />
      ) : (
        <p>
          Sign-in is waiting for the Clerk keys. Add them to .env.local and restart the development
          server.
        </p>
      )}
    </main>
  );
}
