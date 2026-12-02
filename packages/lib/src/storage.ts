/**
 * Submission document storage, shared by the dashboard and the client
 * onboarding app (server-only: import from server actions / route handlers).
 *
 * Production: a PRIVATE Vercel Blob store (set BLOB_READ_WRITE_TOKEN on both
 * Vercel projects, connected to the same store). Both apps can then read what
 * the other wrote — the dashboard and onboarding are separate deployments, so
 * local disk can never be shared between them, and Vercel's filesystem is
 * ephemeral/read-only anyway.
 *
 * Local dev without a token: files go to <repo>/data/uploads as before.
 *
 * `SubmissionDocument.storagePath` encodes the backend:
 *   "blob:submissions/<uuid>/<name>"  -> Vercel Blob pathname
 *   "<uuid>/<file>"                   -> legacy/local disk path under data/uploads
 */

import { randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, stat, unlink, writeFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { Readable } from "node:stream";

import { del, get, head, put } from "@vercel/blob";

const BLOB_PREFIX = "blob:";

/** Repo-root data/uploads (both apps run with cwd = apps/<app>). */
export const UPLOADS_ROOT = resolve(process.cwd(), "..", "..", "data", "uploads");

export class StorageUnavailableError extends Error {
  constructor() {
    super(
      "Document storage isn't configured for this deployment (BLOB_READ_WRITE_TOKEN is not set).",
    );
    this.name = "StorageUnavailableError";
  }
}

export function blobStorageEnabled(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

/** True when uploads can actually be stored (Blob, or local disk outside Vercel). */
export function documentUploadsAvailable(): boolean {
  return blobStorageEnabled() || !process.env.VERCEL;
}

/** Folder every document of a submission lives under in the Blob store. */
export function submissionBlobPrefix(submissionUuid: string): string {
  return `submissions/${submissionUuid}/`;
}

function safeExt(filename: string): string {
  return extname(filename).toLowerCase().replace(/[^.a-z0-9]/g, "").slice(0, 10);
}

/** Store bytes for a submission; returns the value to save as storagePath. */
export async function saveDocument(opts: {
  submissionUuid: string;
  filename: string;
  contentType: string;
  bytes: Buffer;
  /** Optional sub-folder under the submission (e.g. "client"). */
  folder?: string;
}): Promise<string> {
  const sub = opts.folder ? `${opts.folder.replace(/[^a-z0-9-]/gi, "")}/` : "";
  const name = `${sub}${randomBytes(12).toString("hex")}${safeExt(opts.filename)}`;

  if (blobStorageEnabled()) {
    const pathname = `${submissionBlobPrefix(opts.submissionUuid)}${name}`;
    await put(pathname, opts.bytes, {
      access: "private",
      contentType: opts.contentType,
      addRandomSuffix: false,
    });
    return `${BLOB_PREFIX}${pathname}`;
  }
  if (process.env.VERCEL) throw new StorageUnavailableError();

  const full = join(UPLOADS_ROOT, opts.submissionUuid, name);
  await mkdir(join(full, ".."), { recursive: true });
  await writeFile(full, opts.bytes);
  return `${opts.submissionUuid}/${name}`;
}

/** Storage path for a file the browser uploaded straight to Blob. */
export function blobStoragePath(pathname: string): string {
  return `${BLOB_PREFIX}${pathname}`;
}

/** Metadata for a blob the browser uploaded (null if it doesn't exist). */
export async function blobInfo(
  pathname: string,
): Promise<{ size: number; contentType: string } | null> {
  try {
    const h = await head(pathname);
    return { size: h.size, contentType: h.contentType };
  } catch {
    return null;
  }
}

/** Open a stored document for streaming. Null when the file is gone. */
export async function openDocument(
  storagePath: string,
): Promise<{ stream: ReadableStream<Uint8Array>; size: number | null } | null> {
  if (storagePath.startsWith(BLOB_PREFIX)) {
    const r = await get(storagePath.slice(BLOB_PREFIX.length), { access: "private" }).catch(
      () => null,
    );
    if (!r || r.statusCode !== 200) return null;
    return { stream: r.stream, size: r.blob.size };
  }
  const full = join(UPLOADS_ROOT, storagePath);
  try {
    const s = await stat(full);
    return {
      stream: Readable.toWeb(createReadStream(full)) as ReadableStream<Uint8Array>,
      size: s.size,
    };
  } catch {
    return null;
  }
}

/** Read a whole stored document into memory (e.g. for an email attachment). */
export async function readDocumentBytes(storagePath: string): Promise<Buffer> {
  const opened = await openDocument(storagePath);
  if (!opened) throw new Error("Stored document is missing");
  return Buffer.from(await new Response(opened.stream).arrayBuffer());
}

/** Best-effort delete (ignores files that are already gone). */
export async function deleteDocument(storagePath: string): Promise<void> {
  try {
    if (storagePath.startsWith(BLOB_PREFIX)) {
      await del(storagePath.slice(BLOB_PREFIX.length));
    } else {
      await unlink(join(UPLOADS_ROOT, storagePath));
    }
  } catch {
    // ignore
  }
}
