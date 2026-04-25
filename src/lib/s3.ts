import { invoke } from "@tauri-apps/api/core";
import type { Connection } from "@/types";

interface S3Config {
  name: string;
  access_key: string;
  secret_key: string;
  region: string;
  endpoint?: string | null;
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

function toConfig(conn: Connection): S3Config {
  return {
    name: conn.name,
    access_key: conn.accessKey,
    secret_key: conn.secretKey,
    region: conn.region,
    endpoint: conn.endpoint || null,
  };
}

export const s3 = {
  testConnection: (conn: Connection) =>
    invoke<boolean>("test_connection", { config: toConfig(conn) }),

  listBuckets: (conn: Connection) =>
    invoke<BucketInfo[]>("list_buckets", { config: toConfig(conn) }),

  listObjects: (
    conn: Connection,
    bucket: string,
    prefix?: string,
    continuationToken?: string
  ) =>
    invoke<ListObjectsResult>("list_objects", {
      config: toConfig(conn),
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
    invoke<string>("upload_object", {
      config: toConfig(conn),
      bucket,
      key,
      filePath,
    }),

  deleteObject: (conn: Connection, bucket: string, key: string) =>
    invoke<void>("delete_object", { config: toConfig(conn), bucket, key }),

  createBucket: (conn: Connection, name: string) =>
    invoke<void>("create_bucket", { config: toConfig(conn), name }),

  createFolder: (conn: Connection, bucket: string, key: string) =>
    invoke<void>("create_folder", { config: toConfig(conn), bucket, key }),

  getPresignedUrl: (
    conn: Connection,
    bucket: string,
    key: string,
    expiresInSeconds = 3600
  ) =>
    invoke<string>("get_presigned_url", {
      config: toConfig(conn),
      bucket,
      key,
      expiresInSeconds,
    }),
};
