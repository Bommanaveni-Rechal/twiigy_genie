"use client";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { GenieStill } from "@/components/GenieStill";
import { GroupFoodPicker, GroupCart } from "@/components/GroupFoodPicker";
import { GroupShare } from "@/components/GroupShare";
import { Notice, Spinner } from "@/components/ui";
import { api, token } from "@/lib/api";
import { commerceMessage } from "@/lib/commerce";
import { setActiveGroup } from "@/lib/groupSession";

export default function GroupPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const [group, setGroup] = useState<GroupCart | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token()) { router.replace("/login?next=" + encodeURIComponent("/group/" + params.code)); return; }
    api<GroupCart>("/api/groups/" + params.code).then((next) => {
      setGroup(next);
      setActiveGroup(next.code);
    }).catch((err) => setError(commerceMessage(err instanceof Error ? err.message : "Group not found."))).finally(() => setLoading(false));
  }, [params.code, router]);

  if (loading) return <main className="grid min-h-screen place-items-center bg-ivory"><Spinner label="Loading group order." /></main>;
  if (!group) {
    return (
      <div className="min-h-screen bg-ivory">
        <AppNav />
        <main className="page-shell-narrow space-y-4 py-8 pb-24">
          <Notice tone="error">{error || "Group not found or expired."}</Notice>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-ivory font-sans text-ink">
      <AppNav />
      <main className="page-shell space-y-5 py-8 pb-24">
        <div className="flex items-start gap-3">
          <GenieStill pose="wave" className="h-[clamp(3.25rem,8vw,4rem)] w-[clamp(3.25rem,8vw,4rem)] shrink-0" />
          <div className="min-w-0">
            <h1 className="font-display text-3xl font-semibold">Group {group.code}</h1>
            <p className="mt-2 text-sm text-muted">
              {group.host
                ? "Start adding your food now. Friends can join later and add their own dishes."
                : "Add dishes that fit your profile. The host reviews the combined cart."}
              {" "}Expires in {group.expires_in_minutes} min.
            </p>
          </div>
        </div>

        <GroupShare code={group.code} sharePath={group.share_path} />
        {error && <Notice tone="error">{error}</Notice>}
        <GroupFoodPicker code={group.code} onGroup={setGroup} />
      </main>
    </div>
  );
}
