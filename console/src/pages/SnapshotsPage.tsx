import { CameraIcon, CloudArrowUpIcon, TrashIcon } from "@heroicons/react/24/outline";
import { useState } from "react";
import type { SnapshotInfo } from "../lib/types";
import {
  useCreateSnapshot,
  useRemoveSnapshot,
  useRestoreSnapshot,
  useSandboxes,
  useSnapshots,
} from "../lib/queries";
import { Button, Modal, Spinner, useToast } from "../ui";
import { describeError } from "../utils/errors";
import { formatDateTime, shortDigest } from "../utils/format";
import { RefreshIcon } from "../components/icons";

function SnapshotRow({
  snapshot,
  busy,
  onRestore,
  onDelete,
}: {
  snapshot: SnapshotInfo;
  busy: boolean;
  onRestore: (snapshot: SnapshotInfo) => void;
  onDelete: (snapshot: SnapshotInfo) => void;
}) {
  return (
    <tr className="border-b border-[var(--app-border)] last:border-b-0">
      <td className="px-4 py-3">
        <div className="flex items-center gap-2">
          <CameraIcon className="size-4 shrink-0 text-[var(--app-accent)]" />
          <span className="font-mono text-[12px] text-[var(--app-text)]">{snapshot.name}</span>
        </div>
        <p className="mt-0.5 text-[10px] text-[var(--app-muted)]">
          {formatDateTime(snapshot.created_at)}
        </p>
      </td>
      <td className="px-4 py-3 font-mono text-[10px] text-[var(--app-muted)]">
        {shortDigest(snapshot.image_digest, 16)}
      </td>
      <td className="px-4 py-3 text-[11px] text-[var(--app-muted)]">{snapshot.vcpus} vCPU</td>
      <td className="px-4 py-3 text-[11px] text-[var(--app-muted)]">{snapshot.memory_mb} MiB</td>
      <td className="px-4 py-3 text-[11px] text-[var(--app-muted)]">
        {snapshot.network_enabled ? "network" : "offline"}
      </td>
      <td className="px-4 py-3 text-right">
        <div className="flex justify-end gap-2">
          <Button
            size="xs"
            variant="primary"
            disabled={busy}
            onClick={() => onRestore(snapshot)}
            title="Create a VM from this snapshot"
          >
            New VM
          </Button>
          <Button
            size="xs"
            variant="ghost"
            disabled={busy}
            onClick={() => onDelete(snapshot)}
            icon={<TrashIcon className="size-3.5" />}
          >
            Delete
          </Button>
        </div>
      </td>
    </tr>
  );
}

export default function SnapshotsPage() {
  const toast = useToast();
  const snapshots = useSnapshots();
  const sandboxes = useSandboxes();
  const create = useCreateSnapshot();
  const restore = useRestoreSnapshot();
  const remove = useRemoveSnapshot();
  const [sandboxRef, setSandboxRef] = useState("");
  const [name, setName] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<SnapshotInfo | null>(null);
  const [busy, setBusy] = useState(false);

  const list = snapshots.data ?? [];
  const machines = sandboxes.data ?? [];
  const canCreate = sandboxRef !== "" && !busy && !create.isPending;

  const submitCreate = async () => {
    if (sandboxRef === "") return;
    setBusy(true);
    try {
      const result = await create.mutateAsync({
        ref: sandboxRef,
        ...(name.trim() === "" ? {} : { name: name.trim() }),
      });
      toast.success(`Snapshot ${result.snapshot} created`);
      setName("");
    } catch (error) {
      toast.error(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  const submitRestore = async (snapshot: SnapshotInfo) => {
    if (busy) return;
    setBusy(true);
    try {
      const sandbox = await restore.mutateAsync(snapshot.name);
      toast.success(`Created ${sandbox.name} from ${snapshot.name}`);
    } catch (error) {
      toast.error(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    const target = deleteTarget;
    if (target === null) return;
    setBusy(true);
    try {
      await remove.mutateAsync(target.name);
      toast.success(`Removed ${target.name}`);
      setDeleteTarget(null);
    } catch (error) {
      toast.error(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1180px] px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <CameraIcon className="size-4 text-[var(--app-accent)]" />
            <h1 className="text-[18px] font-semibold tracking-tight text-[var(--app-text)]">
              Snapshots
            </h1>
          </div>
          <p className="mt-1 text-[11px] text-[var(--app-muted)]">
            Saved RAM/CPU/disk state. New VM creates a sandbox from a snapshot.
          </p>
        </div>
        <Button
          size="xs"
          variant="ghost"
          onClick={() => void snapshots.refetch()}
          icon={<RefreshIcon className={`size-3.5 ${snapshots.isFetching ? "spinning" : ""}`} />}
        >
          Refresh
        </Button>
      </div>

      <section className="mt-5 border border-[var(--app-border)] bg-[var(--app-panel)]">
        <header className="border-b border-[var(--app-border)] px-4 py-3">
          <h2 className="flex items-center gap-2 text-[12px] font-semibold text-[var(--app-text)]">
            <CloudArrowUpIcon className="size-4 text-[var(--app-muted)]" />
            Create snapshot
          </h2>
          <p className="mt-0.5 text-[11px] text-[var(--app-muted)]">
            Capture a running or paused sandbox. Volumes and data volumes are not supported yet.
          </p>
        </header>
        <div className="flex flex-wrap items-center gap-2 p-4">
          <select
            value={sandboxRef}
            onChange={(event) => setSandboxRef(event.currentTarget.value)}
            className="h-8 min-w-52 border border-[var(--app-border)] bg-[var(--app-code)] px-2.5 text-[12px] text-[var(--app-text)] outline-none focus:border-[var(--app-accent)]"
          >
            <option value="">Select a sandbox…</option>
            {machines.map((sandbox) => (
              <option key={sandbox.id} value={sandbox.id}>
                {sandbox.name} ({sandbox.state})
              </option>
            ))}
          </select>
          <input
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
            placeholder="snapshot name (optional)"
            className="h-8 min-w-56 flex-1 border border-[var(--app-border)] bg-[var(--app-code)] px-2.5 font-mono text-[12px] text-[var(--app-text)] outline-none placeholder:text-[var(--app-faint)] focus:border-[var(--app-accent)]"
          />
          <Button
            variant="primary"
            disabled={!canCreate}
            loading={create.isPending}
            onClick={() => void submitCreate()}
            icon={<CameraIcon className="size-4" />}
          >
            Create
          </Button>
        </div>
      </section>

      <section className="mt-4 border border-[var(--app-border)] bg-[var(--app-panel)]">
        <header className="flex items-center justify-between gap-3 border-b border-[var(--app-border)] px-4 py-3">
          <h2 className="text-[12px] font-semibold text-[var(--app-text)]">Saved snapshots</h2>
          <span className="text-[11px] text-[var(--app-muted)]">{list.length}</span>
        </header>
        {snapshots.isPending ? (
          <div className="flex items-center gap-2 p-4 text-[12px] text-[var(--app-muted)]">
            <Spinner className="size-4" /> Loading snapshots…
          </div>
        ) : snapshots.isError ? (
          <p className="p-4 text-[12px] text-[var(--om-red)]">{describeError(snapshots.error)}</p>
        ) : list.length === 0 ? (
          <p className="p-4 text-[12px] text-[var(--app-muted)]">No snapshots saved yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left">
              <thead className="border-b border-[var(--app-border)] text-[10px] tracking-[0.08em] text-[var(--app-muted)] uppercase">
                <tr>
                  <th className="px-4 py-2 font-medium">Snapshot</th>
                  <th className="px-4 py-2 font-medium">Image</th>
                  <th className="px-4 py-2 font-medium">CPU</th>
                  <th className="px-4 py-2 font-medium">Memory</th>
                  <th className="px-4 py-2 font-medium">Network</th>
                  <th className="px-4 py-2 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {list.map((snapshot) => (
                  <SnapshotRow
                    key={snapshot.name}
                    snapshot={snapshot}
                    busy={busy}
                    onRestore={(value) => void submitRestore(value)}
                    onDelete={setDeleteTarget}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        size="sm"
        title="Delete snapshot?"
        footer={
          <>
            <Button onClick={() => setDeleteTarget(null)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="danger" loading={busy} onClick={() => void confirmDelete()}>
              Delete snapshot
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--app-text)]">
          <span className="font-mono">{deleteTarget?.name}</span> will be removed permanently.
          Existing sandboxes restored from it are not affected.
        </p>
      </Modal>
    </div>
  );
}
