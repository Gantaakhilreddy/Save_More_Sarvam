import { create } from "zustand";
import { toast } from "sonner";
import { loadWorkspace } from "@/lib/lifeos/api";
import type { Workspace } from "@/lib/lifeos/types";

type State = {
  ws: Workspace | null;
  pending: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  markOnboarded: (patch: {
    userId: string;
    preferredName: string;
    timezone: string;
    currency: string;
    locale: string;
    focusAreas: string[];
  }) => void;
};

// Only the most recently requested refresh may replace the current snapshot.
// A slower response from before a mutation must not undo a newer refresh.
let refreshVersion = 0;

export const useLife = create<State>((set) => ({
  ws: null,
  pending: false,
  error: null,
  refresh: async () => {
    const version = ++refreshVersion;
    set({ pending: true });
    try {
      const ws = await loadWorkspace();
      if (version === refreshVersion) set({ ws, pending: false, error: null });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not load your workspace.";
      if (version === refreshVersion) set({ pending: false, error: message });
    }
  },
  markOnboarded: (patch) => {
    set((state) => {
      if (!state.ws || state.ws.profile.userId !== patch.userId) return state;
      return {
        ws: {
          ...state.ws,
          profile: {
            ...state.ws.profile,
            preferredName: patch.preferredName,
            timezone: patch.timezone,
            currency: patch.currency,
            locale: patch.locale,
            focusAreas: patch.focusAreas,
            onboarded: true,
          },
        },
      };
    });
  },
}));

export async function commit(
  run: () => Promise<{ ok: boolean; error?: string } | void | undefined>,
  success?: string,
) {
  try {
    const res = await run();
    if (res && "ok" in res && res.ok === false) {
      toast.error(res.error || "Could not save");
      return false;
    }
    await useLife.getState().refresh();
    if (success) toast.success(success);
    return true;
  } catch (err) {
    toast.error(err instanceof Error ? err.message : "Could not save");
    return false;
  }
}
