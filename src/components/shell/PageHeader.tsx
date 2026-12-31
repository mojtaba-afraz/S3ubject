import type { ReactNode } from "react";

/** Title bar of a full-page screen (Connections, Settings). Drags the window. */
export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header data-tauri-drag-region className="flex h-13 shrink-0 items-center gap-2 border-b px-4 mac:rtl:pl-[84px]">
      <h1 data-tauri-drag-region className="flex-1 text-sm font-semibold">
        {title}
      </h1>
      {children}
    </header>
  );
}
