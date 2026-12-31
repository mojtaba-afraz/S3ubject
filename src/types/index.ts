export type ProviderId =
  | "aws"
  | "r2"
  | "b2"
  | "minio"
  | "do"
  | "wasabi"
  | "custom";

export interface Provider {
  name: string;
  color: string;
  grad: string;
  abbr: string;
}

export type ConnectionStatus = "connected" | "idle" | "error" | "connecting";

/**
 * A saved connection. Its keys are not here: they live in the system
 * keychain, under the connection's id, and only the Rust side reads them.
 */
export interface Connection {
  id: string;
  name: string;
  provider: ProviderId;
  region: string;
  endpoint: string;
  status: ConnectionStatus;
  buckets: number;
  size: string;
}

export interface Bucket {
  id: string;
  name: string;
  region: string;
  size: string;
  objects: number;
  created: string;
  connectionId: string;
}

export type FileItemType = "file" | "folder";

export interface FileItem {
  id: string;
  name: string;
  type: FileItemType;
  size: string;
  modified: string;
  count: number;
  ext: string;
  etag?: string;
  s3Key?: string;
}

export type FileTypeKey =
  | "image"
  | "video"
  | "code"
  | "json"
  | "text"
  | "archive"
  | "pdf"
  | "other";

export interface FileTypeInfo {
  exts: string[];
  color: string;
  icon: string;
  key: FileTypeKey;
}

export interface User {
  name: string;
  email: string;
  plan: string;
  avatar: string;
  storageUsed: number;
  storageTotal: number;
  joined: string;
  apiKey: string;
}

export type Screen = "explorer" | "connections" | "account";
export type SortField = "name" | "size" | "modified";
export type SortDir = "asc" | "desc";
export type ViewMode = "list" | "grid";

export type AccentColor = "cobalt" | "violet" | "emerald" | "rose";

export interface Toast {
  id: string;
  message: string;
  type: "success" | "error" | "info";
}

export interface CtxMenuItem {
  label: string;
  icon?: string;
  action: () => void;
  danger?: boolean;
}

export type CtxMenuDivider = "---";
export type CtxMenuEntry = CtxMenuItem | CtxMenuDivider;

export interface UploadFile {
  id: string;
  name: string;
  size: string;
  progress: number;
  done: boolean;
  error?: boolean;
}

export interface TourStep {
  target: string;
  title: string;
  body: string;
}
