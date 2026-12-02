/**
 * Shared limits for client document uploads (ACORD / SOV). Used by the
 * upload token route, the server actions and the form, so they can't drift.
 * (Not a "use server" module: it exports constants.)
 */

export const ALLOWED_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
  "text/csv",
];
export const ALLOWED_EXT = /\.(pdf|xlsx|xls|csv)$/i;

/** Client uploads per submission (broker uploads don't count). */
export const MAX_CLIENT_FILES = 10;
/** Direct-to-Blob upload limit. */
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
/** Local-dev fallback goes through a server action (next.config bodySizeLimit). */
export const MAX_LOCAL_BYTES = 4 * 1024 * 1024;

/**
 * Client uploads live in their own folder, which is also how they're told
 * apart from staff uploads (uploadedById alone can't: it's nulled when a staff
 * user is deleted).
 */
export const CLIENT_FOLDER = "client";
export const CLIENT_PATH_MARKER = `/${CLIENT_FOLDER}/`;
