/**
 * Filename-safe key for a per-item history file in the static site.
 * Item ids contain spaces/punctuation ("Ab Aeterno Grand Cuisses"), so the key
 * is a slug plus a FNV-1a hash of the exact id. MUST stay identical to
 * `historyKey` in web/src/app/core/static-api.service.ts.
 */
export function historyKey(id: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  const slug = id.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return `${slug}-${h.toString(16).padStart(8, "0")}`;
}
