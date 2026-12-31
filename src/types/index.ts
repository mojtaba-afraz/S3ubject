export type ProviderId = "aws" | "r2" | "b2" | "minio" | "do" | "wasabi" | "custom";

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
  /**
   * Plan size in bytes, typed by the user. S3 has no call for it, so this
   * is the only way to know how full most providers are.
   */
  capacity?: number;
}

/** Live state of a connection (not persisted). */
export interface ConnectionState {
  status: "idle" | "loading" | "connected" | "error";
  /** As thrown: friendlyError() turns it into words. */
  error?: unknown;
}

export interface Bucket {
  name: string;
  /** Milliseconds since the epoch, when the provider reports it. */
  created: number | null;
  connectionId: string;
}

export interface FileItem {
  /** Full object key (folders end with "/"). Also the item's id. */
  key: string;
  /** Name within the current folder, without the trailing "/". */
  name: string;
  kind: "file" | "folder";
  size: number | null;
  modified: number | null;
  ext: string;
  etag?: string;
  storageClass?: string;
}

export type Screen = "explorer" | "connections" | "usage" | "settings";
export type SortField = "name" | "size" | "modified";
export type SortDir = "asc" | "desc";
export type ViewMode = "list" | "grid";
export type ThemeMode = "system" | "light" | "dark";
export type AccentColor = "cobalt" | "violet" | "emerald" | "rose";
export type Language = "en";
