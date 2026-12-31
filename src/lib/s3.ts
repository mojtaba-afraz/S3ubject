import { invoke } from "@tauri-apps/api/core";
import type { Connection } from "@/types";

/** What Rust needs to find a saved connection; its keys come from the keychain. */
interface ConnectionRef {
  id: string;
  region: string;
  endpoint: string | null;
}

/** A connection being set up, with keys typed into the form, not saved yet. */
export interface ConnectionDraft {
  region: string;
  endpoint: string;
  accessKey: string;
  secretKey: string;
}

export interface BucketInfo {
  name: string;
  creation_date?: string;
}

export interface ObjectInfo {
  key: string;
  size: number;
  last_modified?: string;
  e_tag?: string;
  storage_class?: string;
}

export interface ListObjectsResult {
  objects: ObjectInfo[];
  prefixes: string[];
  continuation_token?: string;
}

export interface UsageEntry {
  objects: number;
  bytes: number;
}
export interface UsagePart extends UsageEntry {
  by_ext: Record<string, UsageEntry>;
  by_folder: Record<string, UsageEntry>;
  largest: { key: string; size: number }[];
  continuation_token: string | null;
}

export interface ServerCapacity {
  total: number;
  free: number;
}

function toRef(conn: Connection): ConnectionRef {
  return {
    id: conn.id,
    region: conn.region,
    endpoint: conn.endpoint || null,
  };
}

// Keys from older versions are moved from localStorage to the keychain at
// startup. S3 calls wait for that, so they never run before the keys are
// there. The promise never rejects.
let credentialsReady: Promise<void> = Promise.resolve();

export function holdS3CallsUntil(ready: Promise<void>) {
  credentialsReady = ready;
}

async function call<T>(command: string, args: Record<string, unknown>): Promise<T> {
  await credentialsReady;
  return invoke<T>(command, args);
}

export const credentials = {
  save: (connectionId: string, accessKey: string, secretKey: string) =>
    invoke<void>("save_credentials", { connectionId, accessKey, secretKey }),

  remove: (connectionId: string) =>
    invoke<void>("delete_credentials", { connectionId }),

  exists: (connectionId: string) =>
    invoke<boolean>("has_credentials", { connectionId }),
};

export const s3 = {
  /** Checks keys that are not saved yet; returns the buckets they can see. */
  testConnection: (draft: ConnectionDraft) =>
    invoke<BucketInfo[]>("test_connection", {
      draft: {
        region: draft.region,
        endpoint: draft.endpoint || null,
        access_key: draft.accessKey,
        secret_key: draft.secretKey,
      },
    }),

  listBuckets: (conn: Connection) =>
    call<BucketInfo[]>("list_buckets", { connection: toRef(conn) }),

  listObjects: (
    conn: Connection,
    bucket: string,
    prefix?: string,
    continuationToken?: string
  ) =>
    call<ListObjectsResult>("list_objects", {
      connection: toRef(conn),
      bucket,
      prefix: prefix ?? null,
      continuationToken: continuationToken ?? null,
    }),

  uploadObject: (
    conn: Connection,
    bucket: string,
    key: string,
    filePath: string
  ) =>
    call<string>("upload_object", {
      connection: toRef(conn),
      bucket,
      key,
      filePath,
    }),

  deleteObject: (conn: Connection, bucket: string, key: string) =>
    call<void>("delete_object", { connection: toRef(conn), bucket, key }),

  createBucket: (conn: Connection, name: string) =>
    call<void>("create_bucket", { connection: toRef(conn), name }),

  createFolder: (conn: Connection, bucket: string, key: string) =>
    call<void>("create_folder", { connection: toRef(conn), bucket, key }),

  /** The start of an object as text, for the details panel. */
  previewText: (conn: Connection, bucket: string, key: string, maxBytes: number) =>
    call<{ text: string; truncated: boolean }>("preview_object_text", {
      connection: toRef(conn),
      bucket,
      key,
      maxBytes,
    }),

  /** Local files picked for upload: size (null when unreadable) and whether it is a folder. */
  fileSizes: (paths: string[]) => invoke<{ size: number | null; dir: boolean }[]>("file_sizes", { paths }),

  /** Totals for the next stretch of a bucket (up to maxPages × 1000 objects). */
  scanUsage: (conn: Connection, bucket: string, continuationToken: string | null, maxPages = 10) =>
    call<UsagePart>("scan_usage", { connection: toRef(conn), bucket, continuationToken, maxPages }),

  /** A MinIO server's drive space, when its admin API answers; null otherwise. */
  serverCapacity: (conn: Connection) => call<ServerCapacity | null>("server_capacity", { connection: toRef(conn) }),

  /** Whether each key already exists (asks the server); null = couldn't check. */
  objectsExist: (conn: Connection, bucket: string, keys: string[]) =>
    call<(boolean | null)[]>("objects_exist", { connection: toRef(conn), bucket, keys }),

  getPresignedUrl: (
    conn: Connection,
    bucket: string,
    key: string,
    expiresInSeconds = 3600
  ) =>
    call<string>("get_presigned_url", {
      connection: toRef(conn),
      bucket,
      key,
      expiresInSeconds,
    }),
};
