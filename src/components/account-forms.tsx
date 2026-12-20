"use client";
import { useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { Button } from "./ui";
import { Dialog } from "./interactive";
import { useRouter } from "next/navigation";

const button =
  "press min-h-11 rounded-md bg-accent px-4 py-2 font-semibold text-accent-on disabled:opacity-60";

type Invitation = { email: string; token: string };

export function AccountForm({
  action,
  children,
  submit,
  danger = false,
}: {
  action: "create" | "switch" | "accept" | "invite" | "assign" | "deactivate";
  children?: ReactNode;
  submit: string;
  danger?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [invite, setInvite] = useState<Invitation>();
  const [requestId, setRequestId] = useState("");
  const [confirm, setConfirm] = useState(false);
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (danger && !confirm) {
      setConfirm(true);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const data = new FormData(event.currentTarget);
      const body: Record<string, unknown> = { action };
      for (const [key, value] of data) if (typeof value === "string" && value) body[key] = value;
      if (action === "assign") {
        body.roleIds = data.getAll("roleIds");
        body.teamId = data.get("teamId") || null;
      }
      if (action === "create") {
        body.requestId = requestId || crypto.randomUUID();
        setRequestId(String(body.requestId));
        const logo = data.get("logo");
        if (logo instanceof File && logo.size) {
          if (logo.type !== "image/png" || logo.size > 65536) {
            setError("Choose a PNG up to 64 KB and 512 × 512 pixels.");
            return;
          }
          const bytes = new Uint8Array(await logo.arrayBuffer());
          body.logo = btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
        }
      }
      const endpoint = ["create", "switch", "accept"].includes(action) ? "account" : "members";
      const res = await fetch("/api/v1/" + endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.status === 401) {
        router.replace("/sign-in");
        return;
      }
      const result = await res.json();
      if (!res.ok) {
        setError(result.error?.message || "Please check the form and try again.");
        return;
      }
      if (result.invitation) {
        setInvite(result.invitation);
        return;
      }
      if (action === "switch" || action === "accept" || action === "create") {
        window.location.replace("/dashboard");
        return;
      }
      router.replace("/members");
      router.refresh();
      setBusy(false);
      setConfirm(false);
    } catch {
      setError("Could not confirm the change. Reload before trying again.");
    } finally {
      setBusy(false);
    }
  }
  if (invite) {
    const message =
      "Sign in or register with this email at " +
      window.location.origin +
      "/account and enter this invitation code within 72 hours:\n\n" +
      invite.token;
    return (
      <div className="space-y-3" role="status">
        <p>
          Invitation ready for {invite.email}. Review and send it in your email app. The code
          expires in 72 hours and is shown once.
        </p>
        <code className="bg-surface-2 block rounded-md p-3 break-all">{invite.token}</code>
        <a
          className={button + " inline-block"}
          href={
            "mailto:" +
            encodeURIComponent(invite.email) +
            "?subject=Join%20Shinzo%20CRM&body=" +
            encodeURIComponent(message)
          }
        >
          Open email draft
        </a>{" "}
        <Link className="inline-block p-3 underline" href="/account">
          Done
        </Link>
      </div>
    );
  }
  return (
    <form onSubmit={send} className="grid min-w-0 gap-3 text-sm">
      {children}
      {error && (
        <p role="alert" className="text-coral">
          {error}
        </p>
      )}
      <div>
        <Button variant={danger ? "danger" : "primary"} type="submit" disabled={busy}>
          {busy ? "Saving…" : submit}
        </Button>
      </div>
      {confirm && (
        <Dialog title="Deactivate member?" onClose={() => setConfirm(false)}>
          <p className="mb-5">
            Access will end immediately. Open work will move to the reassignment queue.
          </p>
          {error && (
            <p role="alert" className="text-coral">
              {error}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" disabled={busy}>
              {busy ? "Saving…" : "Confirm deactivation"}
            </Button>
          </div>
        </Dialog>
      )}
    </form>
  );
}
