/* A v4 UUID, for the one thing this app needs one for: an idempotency key.
 *
 * The hire form carries a `submissionId` so a retry after a timeout cannot
 * hire the same person twice. The server does not merely store it — it
 * validates the shape, and answers "Invalid form id." to anything that is
 * not a UUID. The first version of that key was
 * `${Date.now().toString(36)}-${random}`, which is unique and is not a UUID,
 * so every hire was refused at the last step with a message that named
 * nothing the person had filled in.
 *
 * Math.random, not a crypto source, and deliberately: this is a key that has
 * to be *unique for one attempt*, not unguessable. Nothing is authorised by
 * it and nothing leaks if somebody predicts it. Using a real random source
 * would mean expo-crypto, which is a native module, which means nobody can
 * hire anyone until the app is built again. If the platform happens to have
 * crypto.randomUUID, that is used instead, for free.
 */
export function uuid(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (typeof c?.randomUUID === "function") return c.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}
