import { commands, type ConnectionRef } from "@/lib/bindings";
import type { Connection } from "@/types";

// The calls and their types are generated from the Rust commands
// (src/lib/bindings.ts). This file only adds what the app needs on top:
// connections as the store keeps them, and waiting for the keychain.
export type {
  BucketInfo,
  CommandError,
  ErrorKind,
  ListObjectsResult,
  ObjectInfo,
  ServerCapacity,
  TextPreview,
  UsageEntry,
  UsagePart,
} from "@/lib/bindings";

/** A connection being set up, with keys typed into the form, not saved yet. */
export interface ConnectionDraft {
  region: string;
  endpoint: string;
  accessKey: string;
  secretKey: string;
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

async function whenReady<T>(run: () => Promise<T>): Promise<T> {
  await credentialsReady;
  return run();
}

export const credentials = {
  save: (connectionId: string, accessKey: string, secretKey: string) => commands.saveCredentials(connectionId, accessKey, secretKey),
  remove: (connectionId: string) => commands.deleteCredentials(connectionId),
  exists: (connectionId: string) => commands.hasCredentials(connectionId),
};

export const s3 = {
  /** Checks keys that are not saved yet; returns the buckets they can see. */
  testConnection: (draft: ConnectionDraft) =>
    commands.testConnection({
      region: draft.region,
      endpoint: draft.endpoint || null,
      access_key: draft.accessKey,
      secret_key: draft.secretKey,
    }),

  listBuckets: (conn: Connection) => whenReady(() => commands.listBuckets(toRef(conn))),

  listObjects: (conn: Connection, bucket: string, prefix?: string, continuationToken?: string) =>
    whenReady(() => commands.listObjects(toRef(conn), bucket, prefix ?? null, continuationToken ?? null)),

  uploadObject: (conn: Connection, bucket: string, key: string, filePath: string) =>
    whenReady(() => commands.uploadObject(toRef(conn), bucket, key, filePath)),

  deleteObject: (conn: Connection, bucket: string, key: string) => whenReady(() => commands.deleteObject(toRef(conn), bucket, key)),

  createBucket: (conn: Connection, name: string) => whenReady(() => commands.createBucket(toRef(conn), name)),

  createFolder: (conn: Connection, bucket: string, key: string) => whenReady(() => commands.createFolder(toRef(conn), bucket, key)),

  /** The start of an object as text, for the details panel. */
  previewText: (conn: Connection, bucket: string, key: string, maxBytes: number) =>
    whenReady(() => commands.previewObjectText(toRef(conn), bucket, key, maxBytes)),

  /** Local files picked for upload: size (null when unreadable) and whether it is a folder. */
  fileSizes: (paths: string[]) => commands.fileSizes(paths),

  /** Totals for the next stretch of a bucket (up to maxPages × 1000 objects). */
  scanUsage: (conn: Connection, bucket: string, continuationToken: string | null, maxPages = 10) =>
    whenReady(() => commands.scanUsage(toRef(conn), bucket, continuationToken, maxPages)),

  /** A MinIO server's drive space, when its admin API answers; null otherwise. */
  serverCapacity: (conn: Connection) => whenReady(() => commands.serverCapacity(toRef(conn))),

  /** Whether each key already exists (asks the server); null = couldn't check. */
  objectsExist: (conn: Connection, bucket: string, keys: string[]) => whenReady(() => commands.objectsExist(toRef(conn), bucket, keys)),

  getPresignedUrl: (conn: Connection, bucket: string, key: string, expiresInSeconds = 3600) =>
    whenReady(() => commands.getPresignedUrl(toRef(conn), bucket, key, expiresInSeconds)),
};
