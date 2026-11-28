// Image storage for proof photos and avatars.
//
//  - Cloudinary when CLOUDINARY_URL is set (cloudinary://<api_key>:<api_secret>@<cloud_name>, from the Cloudinary dashboard).
//    Images are uploaded under a random, unguessable id and the app fetches them server-side, so the browser
//    only ever sees /api/proofs/<id> (members only) and never the Cloudinary URL.
//  - Local disk (./uploads, or UPLOAD_DIR) otherwise, which is handy for development.
//
// Stored paths are "cld:<public_id>.<ext>" for Cloudinary and "<folder>/<file>" for disk, so images saved
// before switching providers keep working.

import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

// turbopackIgnore: uploads live outside the build output, so don't trace this path.
const UPLOAD_DIR = path.resolve(/*turbopackIgnore: true*/ process.env.UPLOAD_DIR ?? path.join(process.cwd(), "uploads"));
export const MAX_PROOF_BYTES = 8 * 1024 * 1024;
export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
/** Proof photos are deleted this many days after the check-in day. */
export const PROOF_RETENTION_DAYS = 3;

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };
const MIME: Record<string, string> = Object.fromEntries(Object.entries(EXT).map(([m, e]) => [e, m]));

/** Identify the image type from its first bytes. Never trust the browser-supplied type. */
export function sniffImage(buf: Uint8Array): string | null {
  const starts = (...bytes: number[]) => bytes.every((b, i) => buf[i] === b);
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (starts(0x47, 0x49, 0x46, 0x38)) return "image/gif";
  if (starts(0x52, 0x49, 0x46, 0x46) && buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50) return "image/webp";
  return null;
}

// ---------- Cloudinary ----------

interface CloudinaryConfig {
  cloud: string;
  key: string;
  secret: string;
}

function cloudinary(): CloudinaryConfig | null {
  const url = process.env.CLOUDINARY_URL;
  if (!url) return null;
  const m = /^cloudinary:\/\/([^:]+):([^@]+)@([^/?#]+)/.exec(url.trim());
  if (!m) throw new Error("CLOUDINARY_URL should look like cloudinary://<api_key>:<api_secret>@<cloud_name>");
  return { key: decodeURIComponent(m[1]), secret: decodeURIComponent(m[2]), cloud: m[3] };
}

export const storageProvider = (): "cloudinary" | "disk" => (process.env.CLOUDINARY_URL ? "cloudinary" : "disk");

/** Cloudinary request signature: params sorted by name, joined as a query string, plus the API secret, SHA-1. */
function sign(params: Record<string, string>, secret: string): string {
  const toSign = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  return createHash("sha1").update(toSign + secret).digest("hex");
}

async function cloudinaryCall(c: CloudinaryConfig, action: "upload" | "destroy", params: Record<string, string>, file?: Blob) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signed = { ...params, timestamp };
  const form = new FormData();
  for (const [k, v] of Object.entries(signed)) form.set(k, v);
  form.set("api_key", c.key);
  form.set("signature", sign(signed, c.secret));
  if (file) form.set("file", file);
  const res = await fetch(`https://api.cloudinary.com/v1_1/${c.cloud}/image/${action}`, { method: "POST", body: form });
  const json = (await res.json().catch(() => ({}))) as { error?: { message?: string }; public_id?: string; format?: string; result?: string };
  if (!res.ok || json.error) throw new Error(`Cloudinary ${action} failed: ${json.error?.message ?? res.status}`);
  return json;
}

const cloudinaryUrl = (c: CloudinaryConfig, publicIdWithExt: string) => `https://res.cloudinary.com/${c.cloud}/image/upload/${publicIdWithExt}`;

// ---------- public API ----------

export type ImageKind = "proofs" | "avatars";

/** Saves an image and returns its storage path. `folder` groups it (bet id for proofs, "avatars" for avatars). */
export async function saveImage(kind: ImageKind, folder: string, data: Uint8Array): Promise<{ path: string; mime: string }> {
  const mime = sniffImage(data);
  if (!mime) throw new Error("Images must be JPG, PNG, WebP or GIF.");
  const name = randomBytes(16).toString("base64url"); // unguessable, so a leaked folder name reveals nothing

  const c = cloudinary();
  if (c) {
    const publicId = `grindpot/${kind}/${folder}/${name}`;
    const res = await cloudinaryCall(c, "upload", { public_id: publicId }, new Blob([new Uint8Array(data)], { type: mime }));
    return { path: `cld:${res.public_id ?? publicId}.${res.format ?? EXT[mime]}`, mime };
  }

  if (process.env.VERCEL) throw new Error("Image storage isn't set up: add CLOUDINARY_URL in the Vercel project settings.");
  const rel = `${kind}/${folder}/${name}.${EXT[mime]}`;
  await fs.mkdir(path.dirname(resolveInside(rel)), { recursive: true });
  await fs.writeFile(resolveInside(rel), data);
  return { path: rel, mime };
}

function resolveInside(rel: string): string {
  const full = path.resolve(/*turbopackIgnore: true*/ UPLOAD_DIR, rel);
  if (!full.startsWith(UPLOAD_DIR + path.sep)) throw new Error("Bad image path");
  return full;
}

export async function readImage(stored: string): Promise<{ data: Uint8Array; mime: string }> {
  if (stored.startsWith("cld:")) {
    const c = cloudinary();
    if (!c) throw new Error("CLOUDINARY_URL is not set");
    const idWithExt = stored.slice(4);
    const res = await fetch(cloudinaryUrl(c, idWithExt));
    if (!res.ok) throw new Error(`Image not found (${res.status})`);
    const data = new Uint8Array(await res.arrayBuffer());
    return { data, mime: sniffImage(data) ?? MIME[idWithExt.split(".").pop() ?? ""] ?? "application/octet-stream" };
  }
  const data = new Uint8Array(await fs.readFile(/*turbopackIgnore: true*/ resolveInside(stored)));
  return { data, mime: sniffImage(data) ?? "application/octet-stream" };
}

export async function deleteImage(stored: string | null): Promise<void> {
  if (!stored) return;
  if (stored.startsWith("cld:")) {
    const c = cloudinary();
    if (!c) return;
    const publicId = stored.slice(4).replace(/\.[a-z0-9]+$/i, "");
    // invalidate: also clears Cloudinary's CDN cache, so the image stops being served right away.
    await cloudinaryCall(c, "destroy", { public_id: publicId, invalidate: "true" });
    return;
  }
  await fs.rm(resolveInside(stored), { force: true });
}

// Older proof paths ("<betId>/<checkInId>.jpg") are disk paths too, so these keep working.
export const saveProof = (betId: string, data: Uint8Array) => saveImage("proofs", betId, data);
export const deleteProof = deleteImage;
