import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import {
  createSandbox,
  createSnapshot,
  deleteSandbox,
  getSandbox,
  getAllSandboxStats,
  getSandboxLog,
  getSandboxStats,
  getVersion,
  listEvents,
  listImages,
  listKernels,
  listSandboxes,
  listSnapshots,
  pullImage,
  removeImage,
  removeSnapshot,
  restoreSnapshot,
  sleepSandbox,
  wakeSandbox,
} from "./api";
import type { CreateSandboxInput, PullImageInput, SandboxLogSource } from "./api";

/** Stable TanStack Query keys. Mutations invalidate by key prefix. */
export const queryKeys = {
  version: ["version"] as const,
  sandboxes: ["sandboxes"] as const,
  sandbox: (ref: string) => ["sandbox", ref] as const,
  sandboxStats: (ref: string) => ["sandbox-stats", ref] as const,
  sandboxStatsAll: ["sandbox-stats-all"] as const,
  sandboxLogs: (ref: string, source: SandboxLogSource) => ["sandbox-logs", ref, source] as const,
  images: ["images"] as const,
  kernels: ["kernels"] as const,
  snapshots: ["snapshots"] as const,
  events: ["events"] as const,
};

function invalidateSandboxQueries(queryClient: QueryClient, ref?: string): void {
  void queryClient.invalidateQueries({ queryKey: queryKeys.sandboxes });
  void queryClient.invalidateQueries({ queryKey: queryKeys.events });
  if (ref !== undefined) {
    void queryClient.invalidateQueries({ queryKey: queryKeys.sandbox(ref) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.sandboxStats(ref) });
  }
}

/** fastvmd version; fetched once per page load. */
export function useVersion() {
  return useQuery({ queryKey: queryKeys.version, queryFn: getVersion });
}

/** All sandboxes, polled every 5s. */
export function useSandboxes() {
  return useQuery({
    queryKey: queryKeys.sandboxes,
    queryFn: listSandboxes,
    refetchInterval: 5_000,
  });
}

/** One sandbox by name or id; disabled while `ref` is empty. */
export function useSandbox(ref: string | undefined) {
  return useQuery({
    queryKey: queryKeys.sandbox(ref ?? ""),
    queryFn: () => getSandbox(ref ?? ""),
    enabled: Boolean(ref),
  });
}

/** Live utilization stats for one sandbox, polled every 2s. */
export function useSandboxStats(ref: string | undefined) {
  return useQuery({
    queryKey: queryKeys.sandboxStats(ref ?? ""),
    queryFn: () => getSandboxStats(ref ?? ""),
    enabled: Boolean(ref),
    refetchInterval: 2_000,
  });
}

/** Captured logs for one sandbox source; polled while the panel is open. */
export function useSandboxLogs(
  ref: string | undefined,
  source: SandboxLogSource,
  enabled: boolean,
) {
  return useQuery({
    queryKey: queryKeys.sandboxLogs(ref ?? "", source),
    queryFn: () => getSandboxLog(ref ?? "", source),
    enabled: enabled && Boolean(ref),
    refetchInterval: source === "system" ? 5_000 : 3_000,
  });
}

/** Installed daemon kernels; rarely changes, cached for 60s. */
export function useKernels() {
  return useQuery({
    queryKey: queryKeys.kernels,
    queryFn: listKernels,
    staleTime: 60_000,
  });
}

/** Cached utilization for all sandboxes, polled every 3s. */
export function useAllSandboxStats() {
  return useQuery({
    queryKey: queryKeys.sandboxStatsAll,
    queryFn: getAllSandboxStats,
    refetchInterval: 3_000,
  });
}

/** Base disk images; rarely changes, cached for 60s. */
export function useImages() {
  return useQuery({
    queryKey: queryKeys.images,
    queryFn: listImages,
    staleTime: 60_000,
  });
}

/** `POST /v1/images/pull` */
export function usePullImage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: PullImageInput) => pullImage(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.images });
    },
  });
}

export interface RemoveImageVars {
  ref: string;
  force?: boolean;
}

/** `DELETE /v1/images?ref=...` */
export function useRemoveImage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ ref, force }: RemoveImageVars) => removeImage(ref, force),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.images });
    },
  });
}

/** Recent lifecycle events, polled every 5s. */
export function useEvents(limit = 50) {
  return useQuery({
    queryKey: [...queryKeys.events, limit] as const,
    queryFn: () => listEvents(limit),
    refetchInterval: 5_000,
  });
}

export interface SleepSandboxVars {
  ref: string;
  deep: boolean;
}

/** `POST /v1/sandboxes/{ref}/sleep` */
export function useSleepSandbox() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ ref, deep }: SleepSandboxVars) => sleepSandbox(ref, deep),
    onSuccess: (_data, { ref }) => {
      invalidateSandboxQueries(queryClient, ref);
    },
  });
}

/** `POST /v1/sandboxes/{ref}/wake` */
export function useWakeSandbox() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ref: string) => wakeSandbox(ref),
    onSuccess: (_data, ref) => {
      invalidateSandboxQueries(queryClient, ref);
    },
  });
}

/** `DELETE /v1/sandboxes/{ref}` */
export function useDeleteSandbox() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ref: string) => deleteSandbox(ref),
    onSuccess: (_data, ref) => {
      // The sandbox is gone: drop its cached detail/stats queries instead of
      // invalidating them, otherwise an active observer would refetch and 404.
      queryClient.removeQueries({ queryKey: queryKeys.sandbox(ref) });
      queryClient.removeQueries({ queryKey: queryKeys.sandboxStats(ref) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.sandboxes });
      void queryClient.invalidateQueries({ queryKey: queryKeys.events });
    },
  });
}

/** `POST /v1/sandboxes` */
export function useCreateSandbox() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateSandboxInput) => createSandbox(input),
    onSuccess: (sandbox) => {
      invalidateSandboxQueries(queryClient, sandbox.id);
    },
  });
}

/** Saved snapshots; refreshed after snapshot mutations. */
export function useSnapshots() {
  return useQuery({
    queryKey: queryKeys.snapshots,
    queryFn: listSnapshots,
    staleTime: 30_000,
  });
}

/** `POST /v1/sandboxes/{ref}/snapshot` */
export function useCreateSnapshot() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ ref, name }: { ref: string; name?: string }) => createSnapshot(ref, name),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.snapshots });
      void queryClient.invalidateQueries({ queryKey: queryKeys.events });
    },
  });
}

/** Create a new sandbox from a saved snapshot. */
export function useRestoreSnapshot() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => restoreSnapshot(name),
    onSuccess: (sandbox) => {
      invalidateSandboxQueries(queryClient, sandbox.id);
    },
  });
}

/** `DELETE /v1/snapshots/{name}` */
export function useRemoveSnapshot() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => removeSnapshot(name),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.snapshots });
    },
  });
}
