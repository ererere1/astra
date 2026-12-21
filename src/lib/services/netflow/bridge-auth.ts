import { validateBridgeKey } from "../astranet";

export function allowBridgeOrigin(origin: string | null): boolean {
  if (!origin) return true;
  if (origin.startsWith("chrome-extension://")) return true;
  if (origin.startsWith("moz-extension://")) return true;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return true;
  const configured = (process.env.APP_ORIGIN || "").trim();
  if (configured && origin === configured) return true;
  return false;
}

export function hasBridgeKey(req: Request): boolean {
  return validateBridgeKey(req.headers.get("x-astranet-key"));
}
