import { createFileRoute, Navigate, Outlet } from "@tanstack/react-router";
import { useEffect } from "react";
import { Shell } from "@/components/life/shell";
import { Button, WorkspaceSkeleton } from "@/components/life/ui";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { useLife } from "@/lib/lifeos/store";

export const Route = createFileRoute("/_authenticated")({ component: Authenticated });

function Authenticated() {
  const { user, isPending } = useCurrentUserState();
  const ws = useLife((s) => s.ws);
  const pending = useLife((s) => s.pending);
  const error = useLife((s) => s.error);
  const refresh = useLife((s) => s.refresh);

  useEffect(() => {
    if (user && (!ws || ws.profile.userId !== user.id)) void refresh();
  }, [user?.id, ws?.profile.userId, refresh]);

  if (isPending || (user && !ws && (pending || !error))) {
    return <WorkspaceSkeleton />;
  }
  if (!user) return <RedirectToSignIn />;
  if (!ws) {
    return (
      <main className="grid min-h-screen place-items-center bg-paper px-6 text-center">
        <div className="fundie-card p-8">
          <p className="text-muted">{error || "Could not open your workspace."}</p>
          <Button intent="lime" className="mt-4" onClick={() => void refresh()}>Try again</Button>
        </div>
      </main>
    );
  }
  if (!ws.profile.onboarded && !pending) return <Navigate to="/onboarding" />;
  return (
    <Shell>
      <Outlet />
    </Shell>
  );
}
