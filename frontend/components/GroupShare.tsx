"use client";

import { useState } from "react";
import { Button } from "@/components/ui";

export function groupShareUrl(sharePath: string) {
  return typeof window === "undefined" ? sharePath : window.location.origin + sharePath;
}

export function groupShareMessage(code: string, sharePath: string) {
  return `Join my Twiggy Genie group order ${code}: ${groupShareUrl(sharePath)}`;
}

export function GroupShare({ code, sharePath }: { code: string; sharePath: string }) {
  const [copied, setCopied] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [error, setError] = useState("");
  const share = groupShareUrl(sharePath);
  const message = groupShareMessage(code, sharePath);
  const inputId = `group-share-${code}`;

  async function copyLink() {
    setError("");
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(share);
      else throw new Error("clipboard");
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      const input = document.getElementById(inputId) as HTMLInputElement | null;
      input?.focus();
      input?.select();
      const ok = document.execCommand("copy");
      if (ok) {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      } else {
        setError("Could not copy the link. Select it and copy it yourself.");
      }
    }
  }

  function shareWhatsApp() {
    window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer");
  }

  function shareSms() {
    window.location.href = `sms:?&body=${encodeURIComponent(message)}`;
  }

  return (
    <section className="card space-y-4 p-5">
      <div>
        <h2 className="font-display text-lg font-semibold">Share this group</h2>
        <p className="mt-1 text-sm text-muted">Send the link so friends can sign in and add dishes.</p>
      </div>
      <label className="block">
        <span className="mb-2 block text-sm font-medium text-ink">Share link</span>
        <input id={inputId} className="input h-11" readOnly value={share} aria-label="Group share link" />
      </label>
      {!shareOpen ? (
        <Button type="button" block onClick={() => setShareOpen(true)}>Share</Button>
      ) : (
        <div className="grid gap-2 sm:grid-cols-3">
          <Button type="button" variant="ghost" onClick={copyLink}>{copied ? "Copied" : "Copy"}</Button>
          <Button type="button" onClick={shareWhatsApp}>WhatsApp</Button>
          <Button type="button" variant="ghost" onClick={shareSms}>SMS</Button>
        </div>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}
    </section>
  );
}
