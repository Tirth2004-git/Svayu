# Cloudinary implementation (Phase 5)

28 December 2026. Design: [SECURITY_ARCHITECTURE.md](SECURITY_ARCHITECTURE.md), section 7.

## 1. Before real patient files

**Confirm that Cloudinary may be used for medical files.** This is a legal and contract question that the code cannot
answer, and I have not checked your account's plan or terms. Ask Cloudinary about:

- health data under your plan, and a data processing agreement
- the country where files are stored
- how long deleted files stay in their backups

Also check Indian data protection law with a lawyer. Until then, use only made-up files. The current Cloudinary
credentials are also in `.env.example`, so replace them first.

## 2. Files

| File | Purpose |
| --- | --- |
| `server/cloudinary/config.ts` | Reads `CLOUDINARY_URL`. Never sent to a browser |
| `server/cloudinary/upload.ts` | Private upload under a random name |
| `server/cloudinary/access.ts` | Signed links, valid for 5 minutes (new file, moved from `upload.ts`) |
| `server/cloudinary/delete.ts` | Deletes a file and its cached copies |
| `server/services/uploads.ts` | Records in MongoDB, profile photo, deletion queue |
| `server/routes/uploads.ts` | Multer and the routes |

Most of this existed. New in this phase: attachments, the profile photo link, exact copies of scans, and the earlier
check of prescription scans.

## 3. Categories

| Route | Files | Who can open them |
| --- | --- | --- |
| `POST /api/uploads/profile` | JPG, PNG, WebP | Owner |
| `POST /api/uploads/report` | PDF, JPG, PNG, WebP | Owner. A doctor through the doctor route |
| `POST /api/uploads/prescription` | Same | Owner |
| `POST /api/uploads/attachment` (new) | Same | Owner |

Other routes: `GET /api/uploads`, `GET /api/uploads/:id/access`, `DELETE /api/uploads/:id`. The app has no screen for
profile photos or attachments yet, because the frontend was not part of this phase.

## 4. Protection

| Risk | Protection |
| --- | --- |
| A file is public | Stored as `authenticated`. Without a signature the address gives 401 |
| A false file type | The type comes from the first bytes. What the browser says is ignored |
| Files that are too large | Multer stops at 10 MB with 413 |
| Guessing names | Random name without patient details |
| Opening someone else's file | The owner is checked in MongoDB first. Others get 404 |
| A link that spreads | It stops after 5 minutes. Until then, anyone who has it can open the file |
| A doctor without permission | Needs admin approval, the patient's grant and both consents. Each opening is logged |
| Forgotten files | Failed deletions are queued and tried again every 10 minutes |

**Files are not scanned for viruses.**

## 5. Reports and prescriptions

Both work as before. The original is stored after the analysis, and its id is saved as `uploadId`. If storage fails, the
analysis is still saved. Two changes:

- **Scans come back exactly as uploaded.** Cloudinary altered images it stored as images: a test picture went in with 69
  bytes and came out with 82. Medical images are now stored as plain files, like PDFs. Profile photos are still stored
  as images. Older files keep working.
- **A prescription scan is checked before it goes to the AI.** Other files get 415 (finding V4).

A new profile photo replaces the old one, which is deleted.

## 6. Test results

**Automatic tests, with a stand-in for Cloudinary:** 11 of 11 in `tests/uploads.test.ts` pass. They cover upload,
ownership, false types, size, attachments, profile photos, reports, prescriptions, doctor access and deletion, also while
Cloudinary is down.

**Real Cloudinary account,** with a tiny made-up picture and PDF:

| Check | Picture | PDF |
| --- | --- | --- |
| Upload | Works | Works |
| Public address | 404 | 404 |
| Private address without a signature | 401 | 401 |
| Signed link | 200, identical file | 200, identical file |
| Changed link | 401 | 401 |
| Expired link | 401 | 401 |
| After deletion | 404 | 404 |

All test files were deleted from your account.

**Not tested on the real account:** WebP and JPG files, files near 10 MB, and the whole path from the app's screens.
