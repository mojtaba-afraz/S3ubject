import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import { useStore, prefixOf } from "@/store";
import { bucketNameProblem } from "@/lib/constants";
import { notify } from "@/lib/notify";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ErrorBlock } from "@/components/common/EmptyState";
import { ConnectionForm } from "@/components/connections/ConnectionForm";
import { UploadDialog } from "./UploadDialog";
import { CommandPalette, ShortcutsDialog } from "./CommandPalette";

/** Every dialog of the app, driven by store flags. */
export function Dialogs() {
  const onboarded = useStore((s) => s.onboarded);
  return (
    <>
      <ConnectionDialog />
      {onboarded && (
        <>
          <RemoveConnectionDialog />
          <CreateBucketDialog />
          <NewFolderDialog />
          <DeleteFileDialog />
          <UploadDialog />
          <CommandPalette />
          <ShortcutsDialog />
        </>
      )}
    </>
  );
}

function ConnectionDialog() {
  const { t } = useTranslation();
  const dialog = useStore((s) => s.connectionDialog);
  const existing = useStore((s) => (dialog?.mode === "edit" ? s.connections.find((c) => c.id === dialog.connectionId) : undefined));
  const set = useStore((s) => s.set);
  const close = () => set({ connectionDialog: null });

  return (
    <Dialog open={!!dialog} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-h-[calc(100%-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{existing ? t("form.editTitle") : t("form.addTitle")}</DialogTitle>
          <DialogDescription>{t("form.keychainNote")}</DialogDescription>
        </DialogHeader>
        {dialog && (
          <ConnectionForm
            key={existing?.id ?? "new"}
            existing={existing}
            onCancel={close}
            onSaved={({ connection }) => {
              close();
              notify.success(t("form.saved", { name: connection.name }));
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function RemoveConnectionDialog() {
  const { t } = useTranslation();
  const id = useStore((s) => s.removeConnectionTarget);
  const conn = useStore((s) => s.connections.find((c) => c.id === id));
  const removeConnection = useStore((s) => s.removeConnection);
  const set = useStore((s) => s.set);
  const [busy, setBusy] = useState(false);

  return (
    <AlertDialog open={!!conn} onOpenChange={(o) => !o && !busy && set({ removeConnectionTarget: null })}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("connections.removeTitle", { name: conn?.name })}</AlertDialogTitle>
          <AlertDialogDescription>{t("connections.removeBody")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{t("common.cancel")}</AlertDialogCancel>
          <Button
            variant="destructive"
            disabled={busy}
            onClick={async () => {
              if (!conn) return;
              setBusy(true);
              await removeConnection(conn.id);
              setBusy(false);
              set({ removeConnectionTarget: null });
              notify.success(t("connections.removed", { name: conn.name }));
            }}
          >
            {busy && <Loader2 className="animate-spin" />}
            {t("connections.removeConfirm")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function DeleteFileDialog() {
  const { t } = useTranslation();
  const item = useStore((s) => s.deleteTarget);
  const bucket = useStore((s) => s.selectedBucket);
  const deleteFile = useStore((s) => s.deleteFile);
  const set = useStore((s) => s.set);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => setError(null), [item?.key]);

  const confirm = async () => {
    if (!item) return;
    setBusy(true);
    setError(null);
    try {
      await deleteFile(item);
      set({ deleteTarget: null });
      notify.success(t("delete.done", { name: item.name }));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AlertDialog open={!!item} onOpenChange={(o) => !o && !busy && set({ deleteTarget: null })}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="break-all">{t("delete.title", { name: item?.name })}</AlertDialogTitle>
          <AlertDialogDescription>{t("delete.body", { bucket })}</AlertDialogDescription>
        </AlertDialogHeader>
        {error != null && <ErrorBlock error={error} title={t("delete.failed", { name: item?.name })} compact />}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{t("common.cancel")}</AlertDialogCancel>
          <Button variant="destructive" disabled={busy} onClick={() => void confirm()}>
            {busy && <Loader2 className="animate-spin" />}
            {busy ? t("delete.deleting") : t("delete.confirm")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** A dialog with one name field, inline validation and inline server errors. */
function NameDialog({
  open,
  onClose,
  title,
  description,
  label,
  hint,
  submitLabel,
  busyLabel,
  validate,
  onSubmit,
  mono,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  label: string;
  hint?: string;
  submitLabel: string;
  busyLabel: string;
  validate: (value: string) => string | null;
  onSubmit: (value: string) => Promise<void>;
  mono?: boolean;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setValue("");
      setProblem(null);
      setError(null);
    }
  }, [open]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const p = validate(value.trim());
    setProblem(p);
    if (p) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit(value.trim());
      onClose();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-md" closeDisabled={busy}>
        <form onSubmit={submit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription className="break-all">{description}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="name-dialog-input">{label}</Label>
            <Input
              id="name-dialog-input"
              autoFocus
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                if (problem) setProblem(validate(e.target.value.trim()));
              }}
              className={mono ? "font-mono text-xs" : undefined}
              dir="auto"
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              aria-invalid={!!problem}
              aria-describedby="name-dialog-help"
            />
            <p id="name-dialog-help" className={problem ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
              {problem ?? hint}
            </p>
          </div>
          {error != null && <ErrorBlock error={error} compact />}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={busy}>
              {busy && <Loader2 className="animate-spin" />}
              {busy ? busyLabel : submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CreateBucketDialog() {
  const { t } = useTranslation();
  const connId = useStore((s) => s.createBucketFor);
  const conn = useStore((s) => s.connections.find((c) => c.id === connId));
  const createBucket = useStore((s) => s.createBucket);
  const set = useStore((s) => s.set);

  return (
    <NameDialog
      open={!!conn}
      onClose={() => set({ createBucketFor: null })}
      title={t("dialogs.createBucket.title")}
      description={t("dialogs.createBucket.body", { connection: conn?.name })}
      label={t("dialogs.createBucket.name")}
      hint={t("dialogs.createBucket.hint")}
      submitLabel={t("dialogs.createBucket.create")}
      busyLabel={t("dialogs.createBucket.creating")}
      mono
      validate={(v) => {
        const key = bucketNameProblem(v);
        return key ? t(key) : null;
      }}
      onSubmit={async (name) => {
        if (!conn) return;
        await createBucket(conn.id, name);
      }}
    />
  );
}

function NewFolderDialog() {
  const { t } = useTranslation();
  const open = useStore((s) => s.showNewFolder);
  const bucket = useStore((s) => s.selectedBucket);
  const path = useStore((s) => s.path);
  const items = useStore((s) => s.listing.items);
  const createFolder = useStore((s) => s.createFolder);
  const set = useStore((s) => s.set);

  return (
    <NameDialog
      open={open}
      onClose={() => set({ showNewFolder: false })}
      title={t("dialogs.newFolder.title")}
      description={t("dialogs.newFolder.body", { location: `${bucket}/${prefixOf(path)}` })}
      label={t("dialogs.newFolder.name")}
      submitLabel={t("dialogs.newFolder.create")}
      busyLabel={t("dialogs.newFolder.creating")}
      validate={(v) => {
        if (!v) return t("dialogs.newFolder.errEmpty");
        if (v.includes("/")) return t("dialogs.newFolder.errSlash");
        if (items.some((i) => i.name === v)) return t("dialogs.newFolder.errExists");
        return null;
      }}
      onSubmit={createFolder}
    />
  );
}

