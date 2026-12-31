import i18n from "@/i18n";

export interface FriendlyError {
  /** One plain sentence for everyone. */
  message: string;
  /** The raw error text, for "Details". */
  details: string;
  /** Which rule matched, e.g. "badKeys" or "denied" ("generic" when none did). */
  kind: string;
}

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
  const details = String(err instanceof Error ? err.message : err).replace(/^Error:\s*/, "");
  const key = RULES.find(([re]) => re.test(details))?.[1] ?? "errors.generic";
  return { message: i18n.t(key), details, kind: key.replace(/^errors\./, "") };
}
