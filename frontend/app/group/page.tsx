"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { Button, Notice } from "@/components/ui";
import { api, token } from "@/lib/api";

export default function GroupStart() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  useEffect(() => { if (!token()) router.replace("/login?next=/group"); }, [router]);
  return (
    <div className="min-h-screen bg-ivory">
      <AppNav />
      <main className="mx-auto max-w-lg space-y-4 px-4 py-8">
        <h1 className="font-display text-3xl font-semibold">Group order</h1>
        <p className="text-sm text-muted">Create a shared link. Friends must sign in before they can add dishes. The host reviews the combined cart and confirms before any order is placed.</p>
        {error && <Notice tone="error">{error}</Notice>}
        <Button onClick={async () => {
          try {
            const group = await api<{ code: string }>("/api/groups", { method: "POST" });
            router.push("/group/" + group.code);
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not create a group.");
          }
        }}>Create a shared link</Button>
        <div className="flex gap-2">
          <input className="input" placeholder="Enter code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
          <Button variant="ghost" onClick={() => router.push("/group/" + code)}>Join</Button>
        </div>
        <Link href="/" className="text-sm text-forest underline">Back to Genie</Link>
      </main>
    </div>
  );
}
