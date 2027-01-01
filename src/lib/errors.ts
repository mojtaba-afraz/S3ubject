import i18n from "@/i18n";
import type { CommandError, ErrorKind } from "@/lib/s3";

export interface FriendlyError {
  /** One plain sentence for everyone. */
  message: string;
  /** The raw error text, for "Details". */
  details: string;
  /** Which rule matched, e.g. "badKeys" or "denied" ("generic" when none did). */
  kind: string;
}

/** Plain words for each kind of error the Rust side reports. */
const BY_KIND: Record<ErrorKind, string | null> = {
  InvalidCredentials: "errors.badKeys",
  AccessDenied: "errors.denied",
  NoSuchBucket: "errors.noBucket",
  NoSuchKey: "errors.noObject",
  NotFound: "errors.notFound",
  BucketTaken: "errors.bucketTaken",
  InvalidBucketName: "errors.bucketName",
  BucketNotEmpty: "errors.bucketNotEmpty",
  Unreachable: "errors.unreachable",
  Tls: "errors.tls",
  NotSupported: "errors.notSupported",
  NoKeys: "errors.noKeys",
  Keychain: "errors.keychain",
  ServerBusy: "errors.serverBusy",
  Cancelled: "errors.cancelled",
  LocalFile: "errors.localFile",
  UnsafeName: "errors.unsafeName",
  // Not sorted on the Rust side: the text rules below may still know it.
  Other: null,
};

function isCommandError(err: unknown): err is CommandError {
  return (
    typeof err === "object" &&
    err !== null &&
    typeof (err as CommandError).kind === "string" &&
    typeof (err as CommandError).message === "string"
  );
}

/** For errors that arrive as plain text: from Tauri itself, or from JavaScript. */
const RULES: Array<[RegExp, string]> = [
  [/No saved keys/i, "errors.noKeys"],
  [/keychain|Secret Service/i, "errors.keychain"],
  [/InvalidAccessKeyId|SignatureDoesNotMatch|InvalidToken|AuthorizationHeaderMalformed/i, "errors.badKeys"],
  [/AccessDenied|Forbidden|\b403\b/i, "errors.denied"],
  [/NoSuchBucket/i, "errors.noBucket"],
  [/NoSuchKey/i, "errors.noObject"],
  // A bare 404 is also what a wrong endpoint path returns, so it gets its own words.
  [/\b404\b|NotFound/i, "errors.notFound"],
  [/BucketAlreadyExists|BucketAlreadyOwnedByYou/i, "errors.bucketTaken"],
  [/InvalidBucketName/i, "errors.bucketName"],
  [/BucketNotEmpty/i, "errors.bucketNotEmpty"],
  [
    /dispatch failure|connection refused|dns error|failed to lookup|timed? ?out|Connection reset|io error|tcp connect/i,
    "errors.unreachable",
  ],
  [/certificate|\btls\b|\bssl\b/i, "errors.tls"],
  [/NotImplemented|not implemented/i, "errors.notSupported"],
];

/** Turns an error from Rust or the SDK into words a non-developer can act on. */
export function friendlyError(err: unknown): FriendlyError {
  const typed = isCommandError(err);
  const details = typed ? err.message : String(err instanceof Error ? err.message : err).replace(/^Error:\s*/, "");
  const key = (typed && BY_KIND[err.kind]) || RULES.find(([re]) => re.test(details))?.[1] || "errors.generic";
  return { message: i18n.t(key), details, kind: key.replace(/^errors\./, "") };
}
