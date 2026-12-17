/** Mirrors the API rule (backend/src/common/utils/password.ts). */
export const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d).{10,128}$|^.{16,128}$/;
export const PASSWORD_HINT = 'At least 10 characters with a letter and a number (or a 16+ character passphrase).';
