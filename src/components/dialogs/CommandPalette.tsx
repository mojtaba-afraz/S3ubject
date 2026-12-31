import { useTranslation } from "react-i18next";
import { FolderPlus, Keyboard, LayoutGrid, PlugZap, Plus, RefreshCw, Search, Settings, Upload, HardDrive, ChartPie } from "lucide-react";
import { useStore } from "@/store";
import { actions } from "@/lib/actions";
import { modKey, isMac } from "@/lib/platform";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { BucketIcon, ProviderBadge } from "@/components/common/icons";

export function CommandPalette() {
  const { t } = useTranslation();
  const open = useStore((s) => s.showPalette);
  const connections = useStore((s) => s.connections);
  const buckets = useStore((s) => s.buckets);
  const viewMode = useStore((s) => s.viewMode);
  const set = useStore((s) => s.set);
  const openBucket = useStore((s) => s.openBucket);
  const hasBucket = actions.hasBucket();

  /** Close first so the next dialog gets focus. */
  const run = (fn: () => void) => () => {
    set({ showPalette: false });
    setTimeout(fn, 0);
  };

  return (
    <CommandDialog
      open={open}
      onOpenChange={(o) => set({ showPalette: o })}
      title={t("toolbar.palette")}
      description={t("dialogs.palette.placeholder")}
    >
      <Command>
        <CommandInput placeholder={t("dialogs.palette.placeholder")} />
        <CommandList>
          <CommandEmpty>{t("dialogs.palette.empty")}</CommandEmpty>
          {hasBucket && (
            <CommandGroup heading={t("dialogs.palette.explorer")}>
              <CommandItem onSelect={run(actions.upload)}>
                <Upload /> {t("toolbar.upload")}
                <CommandShortcut>{modKey}U</CommandShortcut>
              </CommandItem>
              <CommandItem onSelect={run(actions.newFolder)}>
                <FolderPlus /> {t("toolbar.newFolder")}
                <CommandShortcut>⇧{modKey}N</CommandShortcut>
              </CommandItem>
              <CommandItem onSelect={run(actions.focusSearch)}>
                <Search /> {t("toolbar.search")}
                <CommandShortcut>{modKey}F</CommandShortcut>
              </CommandItem>
              <CommandItem onSelect={run(actions.refresh)}>
                <RefreshCw /> {t("common.refresh")}
                <CommandShortcut>{modKey}R</CommandShortcut>
              </CommandItem>
              <CommandItem onSelect={run(() => actions.setView(viewMode === "list" ? "grid" : "list"))}>
                <LayoutGrid /> {t("dialogs.palette.toggleView")}
              </CommandItem>
            </CommandGroup>
          )}
          <CommandGroup heading={t("dialogs.palette.actions")}>
            <CommandItem onSelect={run(actions.addConnection)}>
              <Plus /> {t("nav.addConnection")}
              <CommandShortcut>{modKey}N</CommandShortcut>
            </CommandItem>
            {connections.length > 0 && (
              <CommandItem onSelect={run(() => actions.newBucket())}>
                <Plus /> {t("nav.newBucket")}
              </CommandItem>
            )}
            <CommandItem onSelect={run(actions.shortcuts)}>
              <Keyboard /> {t("nav.shortcuts")}
              <CommandShortcut>{modKey}/</CommandShortcut>
            </CommandItem>
          </CommandGroup>
          <CommandGroup heading={t("dialogs.palette.go")}>
            <CommandItem onSelect={run(() => actions.go("explorer"))}>
              <HardDrive /> {t("nav.storage")}
            </CommandItem>
            <CommandItem onSelect={run(() => actions.go("connections"))}>
              <PlugZap /> {t("nav.connections")}
            </CommandItem>
            <CommandItem onSelect={run(() => actions.go("usage"))}>
              <ChartPie /> {t("nav.usage")}
            </CommandItem>
            <CommandItem onSelect={run(() => actions.go("settings"))}>
              <Settings /> {t("nav.settings")}
            </CommandItem>
          </CommandGroup>
          {connections.some((c) => buckets[c.id]?.length) && (
            <>
              <CommandSeparator />
              <CommandGroup heading={t("dialogs.palette.buckets")}>
                {connections.flatMap((c) =>
                  (buckets[c.id] ?? []).map((b) => (
                    <CommandItem key={`${c.id}/${b.name}`} value={`${b.name} ${c.name}`} onSelect={run(() => openBucket(c.id, b.name))}>
                      <BucketIcon />
                      <span className="min-w-0 flex-1 truncate">{b.name}</span>
                      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <ProviderBadge provider={c.provider} className="size-4 text-[7px]" />
                        {c.name}
                      </span>
                    </CommandItem>
                  ))
                )}
              </CommandGroup>
            </>
          )}
        </CommandList>
      </Command>
    </CommandDialog>
  );
}

/** Between two alternative key combinations in the shortcuts list. */
const OR = "|or|";

export function ShortcutsDialog() {
  const { t } = useTranslation();
  const open = useStore((s) => s.showShortcuts);
  const set = useStore((s) => s.set);
  const del = isMac ? [modKey, "⌫"] : ["Delete"];

  const groups: Array<{ title: string; rows: Array<[string, string[]]> }> = [
    {
      title: t("dialogs.palette.actions"),
      rows: [
        [t("dialogs.shortcuts.palette"), [modKey, "K"]],
        [t("dialogs.shortcuts.shortcuts"), [modKey, "/"]],
        [t("dialogs.shortcuts.addConnection"), [modKey, "N"]],
        [t("dialogs.shortcuts.upload"), [modKey, "U"]],
        [t("dialogs.shortcuts.newFolder"), ["⇧", modKey, "N"]],
        [t("dialogs.shortcuts.search"), [modKey, "F"]],
        [t("dialogs.shortcuts.refresh"), [modKey, "R"]],
        [t("dialogs.shortcuts.listView"), [modKey, "1"]],
        [t("dialogs.shortcuts.gridView"), [modKey, "2"]],
      ],
    },
    {
      title: t("dialogs.palette.explorer"),
      rows: [
        [t("dialogs.shortcuts.move"), ["↑", "↓"]],
        [t("dialogs.shortcuts.firstLast"), ["Home", "End"]],
        [t("dialogs.shortcuts.extend"), ["⇧", "↑", "↓"]],
        [t("dialogs.shortcuts.toggle"), ["Space"]],
        [t("dialogs.shortcuts.open"), isMac ? ["↵", OR, modKey, "↓"] : ["↵"]],
        [t("dialogs.shortcuts.up"), isMac ? [modKey, "↑"] : [modKey, "↑", OR, "⌫"]],
        [t("dialogs.shortcuts.menu"), ["⇧", "F10"]],
        [t("dialogs.shortcuts.selectAll"), [modKey, "A"]],
        [t("dialogs.shortcuts.delete"), del],
        [t("dialogs.shortcuts.escape"), ["Esc"]],
      ],
    },
  ];

  return (
    <Dialog open={open} onOpenChange={(o) => set({ showShortcuts: o })}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("dialogs.shortcuts.title")}</DialogTitle>
          <DialogDescription className="sr-only">{t("dialogs.shortcuts.title")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-6 sm:grid-cols-2">
          {groups.map((g) => (
            <section key={g.title}>
              <h3 className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{g.title}</h3>
              <dl className="space-y-1">
                {g.rows.map(([label, keys]) => (
                  <div key={label} className="flex h-7 items-center justify-between gap-3 text-sm">
                    <dt>{label}</dt>
                    <dd>
                      <KbdGroup>
                        {keys.map((k, i) =>
                          k === OR ? (
                            <span key={i} className="px-0.5 text-xs text-muted-foreground">
                              {t("common.or")}
                            </span>
                          ) : (
                            <Kbd key={i}>{k}</Kbd>
                          )
                        )}
                      </KbdGroup>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
