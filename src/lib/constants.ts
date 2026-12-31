import {
  FileArchive,
  FileCode2,
  FileJson2,
  FileText,
  FileVideo2,
  File as FileIcon,
  FileImage,
  FileAudio2,
  FileSpreadsheet,
  type LucideIcon,
} from "lucide-react";
import type { ProviderId, AccentColor } from "@/types";

export const APP_REPO_URL = "https://github.com/mojtaba-afraz/S3ubject";
export const APP_WEBSITE_URL = "https://s3ubject.ir";

export interface Provider {
  name: string;
  /** Two-letter monogram on the provider badge. */
  abbr: string;
  color: string;
  /** Region filled in when the provider is picked. */
  defaultRegion: string;
  /** S3-compatible services need their own endpoint; AWS does not. */
  needsEndpoint: boolean;
  /** Example endpoint shown as a placeholder (not filled in). */
  endpointExample?: string;
  regionExample?: string;
}

export const PROVIDERS: Record<ProviderId, Provider> = {
  aws: { name: "AWS S3", abbr: "S3", color: "#E8890C", defaultRegion: "us-east-1", needsEndpoint: false, regionExample: "eu-central-1" },
  r2: {
    name: "Cloudflare R2",
    abbr: "R2",
    color: "#F38020",
    defaultRegion: "auto",
    needsEndpoint: true,
    endpointExample: "https://<account-id>.r2.cloudflarestorage.com",
  },
  b2: {
    name: "Backblaze B2",
    abbr: "B2",
    color: "#D9322A",
    defaultRegion: "us-west-004",
    needsEndpoint: true,
    endpointExample: "https://s3.us-west-004.backblazeb2.com",
  },
  minio: {
    name: "MinIO",
    abbr: "MN",
    color: "#C72C48",
    defaultRegion: "us-east-1",
    needsEndpoint: true,
    endpointExample: "http://localhost:9000",
  },
  do: {
    name: "DigitalOcean Spaces",
    abbr: "DO",
    color: "#0069FF",
    defaultRegion: "nyc3",
    needsEndpoint: true,
    endpointExample: "https://nyc3.digitaloceanspaces.com",
  },
  wasabi: {
    name: "Wasabi",
    abbr: "WB",
    color: "#2E9D37",
    defaultRegion: "us-east-1",
    needsEndpoint: true,
    endpointExample: "https://s3.wasabisys.com",
  },
  custom: {
    name: "Other S3-compatible",
    abbr: "S3",
    color: "#6B5BD6",
    defaultRegion: "us-east-1",
    needsEndpoint: true,
    endpointExample: "https://s3.example.com",
  },
};

export const PROVIDER_ORDER: ProviderId[] = ["aws", "r2", "b2", "minio", "do", "wasabi", "custom"];

export type FileTypeKey = "image" | "video" | "audio" | "code" | "json" | "text" | "sheet" | "archive" | "pdf" | "other";

interface FileTypeInfo {
  exts: string[];
  icon: LucideIcon;
  /** Tailwind text color class for the icon tint. */
  tint: string;
}

export const FILE_TYPES: Record<FileTypeKey, FileTypeInfo> = {
  image: { exts: ["jpg", "jpeg", "png", "webp", "gif", "svg", "avif", "bmp", "ico", "heic"], icon: FileImage, tint: "text-violet-500" },
  video: { exts: ["mp4", "mov", "avi", "mkv", "webm", "m4v"], icon: FileVideo2, tint: "text-fuchsia-600" },
  audio: { exts: ["mp3", "wav", "flac", "ogg", "m4a", "aac"], icon: FileAudio2, tint: "text-pink-500" },
  code: {
    exts: ["js", "ts", "jsx", "tsx", "css", "html", "py", "go", "rs", "java", "rb", "php", "sh", "yml", "yaml", "toml", "sql"],
    icon: FileCode2,
    tint: "text-teal-500",
  },
  json: { exts: ["json", "jsonl", "ndjson"], icon: FileJson2, tint: "text-lime-600" },
  text: { exts: ["md", "txt", "log", "xml", "ini", "env"], icon: FileText, tint: "text-sky-500" },
  sheet: { exts: ["csv", "tsv", "xlsx", "xls"], icon: FileSpreadsheet, tint: "text-emerald-600" },
  archive: { exts: ["zip", "gz", "tar", "rar", "7z", "tgz", "bz2", "zst"], icon: FileArchive, tint: "text-amber-600" },
  pdf: { exts: ["pdf"], icon: FileText, tint: "text-red-500" },
  other: { exts: [], icon: FileIcon, tint: "text-muted-foreground" },
};

export function getFileType(ext = ""): FileTypeKey {
  const e = ext.toLowerCase();
  for (const [key, info] of Object.entries(FILE_TYPES) as [FileTypeKey, FileTypeInfo][]) {
    if (info.exts.includes(e)) return key;
  }
  return "other";
}

/** Types the details panel can show as text (read from the start of the object). */
export const TEXT_PREVIEW_TYPES: FileTypeKey[] = ["code", "json", "text", "sheet"];
/** Binary formats inside those types (Excel files are zipped XML, not text). */
export const NO_TEXT_PREVIEW_EXTS = ["xlsx", "xls"];
export const TEXT_PREVIEW_BYTES = 64 * 1024;

export const ACCENTS: AccentColor[] = ["cobalt", "violet", "emerald", "rose"];
/** Swatch colors for the accent picker; match [data-accent] in index.css. */
export const ACCENT_SWATCH: Record<AccentColor, string> = {
  cobalt: "oklch(0.545 0.2 258)",
  violet: "oklch(0.53 0.22 293)",
  emerald: "oklch(0.52 0.13 160)",
  rose: "oklch(0.56 0.21 14)",
};

/** S3 bucket naming rules (the common subset all providers accept). */
export function bucketNameProblem(name: string): string | null {
  if (name.length < 3 || name.length > 63) return "dialogs.createBucket.errLength";
  if (!/^[a-z0-9.-]+$/.test(name)) return "dialogs.createBucket.errChars";
  if (!/^[a-z0-9]/.test(name) || !/[a-z0-9]$/.test(name)) return "dialogs.createBucket.errEdges";
  if (/\.\./.test(name) || /^\d+\.\d+\.\d+\.\d+$/.test(name)) return "dialogs.createBucket.errDots";
  return null;
}
