import { AwsV4Signer } from "npm:aws4fetch@1.0.20";
import { photoAccess, type Sign } from "./handler.ts";

function required(name: string) {
  const value = Deno.env.get(name)?.trim();
  if (!value) throw Error("Missing " + name);
  return value;
}
function apiKey(keys: string, legacy: string): string {
  const json = Deno.env.get(keys);
  return (json && JSON.parse(json).default) || required(legacy);
}
const endpoint = required("R2_ENDPOINT").replace(/\/$/, "");
const bucket = required("R2_BUCKET");
if (
  !/^https:\/\/[a-f0-9]{32}(?:\.(?:eu|fedramp))?\.r2\.cloudflarestorage\.com$/.test(
    endpoint,
  ) ||
  !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket)
)
  throw Error("Invalid R2 endpoint or bucket");
const credentials = {
  accessKeyId: required("R2_ACCESS_KEY_ID"),
  secretAccessKey: required("R2_SECRET_ACCESS_KEY"),
  service: "s3",
  region: "auto",
};
const sign: Sign = async (method, key, seconds, headers) => {
  if (
    !/^(pending|photos)\/[a-f0-9-]+\/[a-f0-9-]+\/[a-f0-9-]+\/(full|thumb)\.jpg$/.test(
      key,
    )
  )
    throw Error("Unexpected storage key");
  const url = new URL(endpoint + "/" + bucket + "/" + key);
  url.searchParams.set("X-Amz-Expires", String(seconds));
  const signed = await new AwsV4Signer({
    ...credentials,
    url: url.href,
    method,
    headers,
    signQuery: true,
    allHeaders: true,
  }).sign();
  return signed.url.toString();
};
Deno.serve(
  photoAccess({
    preBeta: Deno.env.get("PRE_BETA")?.toLowerCase() === "true",
    claimSecret: Deno.env.get("CLAIM_CODE_SECRET"),
    cleanupSecret: Deno.env.get("MEDIA_CLEANUP_SECRET"),
    origins: required("APP_ORIGINS")
      .split(",")
      .map((s) => s.trim()),
    supabase: required("SUPABASE_URL"),
    publicKey: apiKey("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY"),
    serviceKey: apiKey("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY"),
    sign,
  }),
);
