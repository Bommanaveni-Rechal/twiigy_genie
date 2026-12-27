"use client";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { GenieStill } from "@/components/GenieStill";
import { GroupFoodPicker } from "@/components/GroupFoodPicker";
import { GroupShare } from "@/components/GroupShare";
import { Button, Notice, Spinner } from "@/components/ui";
import { api, token } from "@/lib/api";
import { commerceMessage } from "@/lib/commerce";
import { getActiveGroup, setActiveGroup } from "@/lib/groupSession";

type CreatedGroup = { code: string; share_path: string };

export default function GroupStart() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState<"order" | "invite" | "">("");
  const [created, setCreated] = useState<CreatedGroup | null>(null);
  const [showInvite, setShowInvite] = useState(false);
  const [ordering, setOrdering] = useState(false);

  useEffect(() => {
    if (!token()) { router.replace("/login?next=/group"); return; }
    setReady(true);
    const active = getActiveGroup();
    if (!active) return;
    api<{ code: string; share_path: string }>("/api/groups/" + active).then((group) => {
      setCreated({ code: group.code, share_path: group.share_path });
      setOrdering(true);
    }).catch(() => {});
  }, [router]);

  async function ensureGroup() {
    if (created) return created;
    const group = await api<CreatedGroup>("/api/groups", { method: "POST" });
    setCreated(group);
    return group;
  }

  async function startOwnOrder() {
    setBusy("order");
    setError("");
    try {
      const group = await ensureGroup();
      setActiveGroup(group.code);
      setOrdering(true);
    } catch (err) {
      setError(commerceMessage(err instanceof Error ? err.message : "Could not start your group order."));
    }
    setBusy("");
  }

  async function createInvite() {
    setBusy("invite");
    setError("");
    try {
      await ensureGroup();
      setShowInvite(true);
    } catch (err) {
      setError(commerceMessage(err instanceof Error ? err.message : "Could not create a group link."));
    }
    setBusy("");
  }

  function joinGroup(event: FormEvent) {
    event.preventDefault();
    const next = code.trim().toUpperCase();
    if (!next) {
      setError("Enter a group code.");
      return;
    }
    setActiveGroup(next);
    router.push("/group/" + next);
  }

  if (!ready) return <main className="grid min-h-screen place-items-center bg-ivory"><Spinner label="Checking your account." /></main>;

  return (
    <div className="min-h-screen bg-ivory font-sans text-ink">
      <AppNav />
      <main className={`space-y-5 py-8 pb-24 ${ordering ? "page-shell" : "page-shell-narrow"}`}>
        <div className="flex items-start gap-3">
          <GenieStill pose="wave" className="h-[clamp(3.25rem,8vw,4rem)] w-[clamp(3.25rem,8vw,4rem)] shrink-0" />
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-semibold text-forest sm:text-3xl">Let's order together!</h1>
            <p className="mt-2 text-sm text-muted">Create your group, start adding your favourite food and invite friends whenever you're ready.</p>
          </div>
        </div>
        {error && <Notice tone="error">{error}</Notice>}

        <section className="card space-y-3 p-5">
          <p className="text-sm text-muted">Start adding your food now. Invite friends whenever you are ready.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <Button type="button" variant="ghost" block disabled={Boolean(busy)} onClick={createInvite}>
              {busy === "invite" ? "Creating invite…" : "Invite"}
            </Button>
            <Button type="button" block disabled={Boolean(busy) || ordering} onClick={startOwnOrder}>
              {busy === "order" ? "Opening your order…" : ordering ? "Adding food" : created ? "Continue ordering" : "Start ordering"}
            </Button>
          </div>
        </section>

        {showInvite && created && <GroupShare code={created.code} sharePath={created.share_path} />}

        {ordering && created && <GroupFoodPicker code={created.code} />}

        {!ordering && (
          <section className="card space-y-4 p-5">
            <div>
              <h2 className="font-display text-lg font-semibold">Join a group</h2>
              <p className="mt-1 text-sm text-muted">Enter the code a friend shared with you.</p>
            </div>
            <form className="flex flex-col gap-2 sm:flex-row" onSubmit={joinGroup}>
              <input
                className="input h-11"
                placeholder="Enter code"
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase())}
                aria-label="Group code"
              />
              <Button type="submit" variant="ghost" className="sm:w-28">Join</Button>
            </form>
          </section>
        )}
      </main>
    </div>
  );
}
