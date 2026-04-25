import type {
  Provider,
  ProviderId,
  FileTypeInfo,
  FileTypeKey,
  User,
} from "@/types";

export const PROVIDERS: Record<ProviderId, Provider> = {
  aws: { name: "AWS S3", color: "#FF9900", grad: "#FF6B00,#FFB800", abbr: "S3" },
  r2: { name: "Cloudflare R2", color: "#F48120", grad: "#E05A00,#FFA040", abbr: "R2" },
  b2: { name: "Backblaze B2", color: "#E33B27", grad: "#C02010,#FF5A40", abbr: "B2" },
  minio: { name: "MinIO", color: "#C72C48", grad: "#A01030,#E05070", abbr: "MN" },
  do: { name: "DigitalOcean", color: "#0080FF", grad: "#0050CC,#40A0FF", abbr: "DO" },
  wasabi: { name: "Wasabi", color: "#3DB843", grad: "#208830,#60D060", abbr: "WB" },
  custom: { name: "Custom Endpoint", color: "#8866FF", grad: "#5533CC,#AA88FF", abbr: "CS" },
};

export const FILE_TYPES: Record<FileTypeKey, Omit<FileTypeInfo, "key">> = {
  image: { exts: ["jpg", "jpeg", "png", "webp", "gif", "svg"], color: "#FF9F58", icon: "🖼" },
  video: { exts: ["mp4", "mov", "avi", "mkv"], color: "#7B8FE8", icon: "🎬" },
  code: { exts: ["js", "ts", "jsx", "tsx", "css", "html", "py"], color: "#58D9B8", icon: "</>" },
  json: { exts: ["json"], color: "#A8E858", icon: "{}" },
  text: { exts: ["md", "txt", "csv", "xml"], color: "#58B8E8", icon: "T" },
  archive: { exts: ["zip", "gz", "tar", "rar"], color: "#E88858", icon: "▦" },
  pdf: { exts: ["pdf"], color: "#E85858", icon: "P" },
  other: { exts: [], color: "rgba(255,255,255,0.4)", icon: "◻" },
};

export function getFileType(ext = ""): FileTypeInfo {
  for (const [key, info] of Object.entries(FILE_TYPES)) {
    if (key === "other") continue;
    if (info.exts.includes(ext.toLowerCase())) {
      return { ...info, key: key as FileTypeKey };
    }
  }
  return { ...FILE_TYPES.other, key: "other" };
}

export const ACCENT_COLORS: Record<string, string> = {
  cobalt: "oklch(65% 0.22 245)",
  violet: "oklch(65% 0.22 295)",
  emerald: "oklch(65% 0.18 155)",
  rose: "oklch(65% 0.22 15)",
};

export const DEFAULT_USER: User = {
  name: "User",
  email: "",
  plan: "Free",
  avatar: "U",
  storageUsed: 0,
  storageTotal: 0,
  joined: new Date().toLocaleDateString("en-US", { month: "short", year: "numeric" }),
  apiKey: "",
};

export const TOUR_STEPS = [
  { target: "[data-tour='sidebar']", title: "Sidebar Navigator", body: "Switch between Explorer, Connections, and Account. Expand connections to browse buckets." },
  { target: "[data-tour='toolbar']", title: "Toolbar", body: "Upload files, toggle list/grid view, open the command palette, and search across buckets." },
  { target: "[data-tour='explorer']", title: "File Explorer", body: "Browse objects. Click to preview, right-click for options, ⌘+click to multi-select, drag files to upload." },
  { target: "[data-tour='statusbar']", title: "Status Bar", body: "See real-time storage stats, active transfers, and connection health at a glance." },
  { target: "[data-tour='add-connection']", title: "Add Connection", body: "Connect any S3-compatible storage — AWS, R2, B2, MinIO, DigitalOcean, Wasabi, or a custom endpoint." },
];

export const KEYBOARD_SHORTCUTS = [
  { keys: ["⌘", "K"], label: "Command palette" },
  { keys: ["⌘", "/"], label: "Keyboard shortcuts" },
  { keys: ["↑", "↓"], label: "Navigate files" },
  { keys: ["Space"], label: "Quick preview" },
  { keys: ["Enter"], label: "Open file / folder" },
  { keys: ["Delete"], label: "Delete selected" },
  { keys: ["⌘", "A"], label: "Select all" },
  { keys: ["⌘", "U"], label: "Upload" },
  { keys: ["⌘", "N"], label: "New connection" },
  { keys: ["⌘", "G"], label: "Grid view" },
  { keys: ["⌘", "L"], label: "List view" },
  { keys: ["⌘", "F"], label: "Focus search" },
  { keys: ["⌘", "↑"], label: "Go up a folder" },
  { keys: ["Esc"], label: "Close / dismiss" },
];
