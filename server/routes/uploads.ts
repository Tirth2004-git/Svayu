import express from 'express';
import multer from 'multer';
import { isCloudinaryConfigured } from '../cloudinary/config.ts';
import { createAccessLink } from '../cloudinary/access.ts';
import { getPatientId } from '../middleware/auth.ts';
import { findRecords, loadForPatient } from '../repositories/records.ts';
import { addAuditLog } from '../services/audit.ts';
import { removeUpload, storeUpload, useAsProfilePhoto } from '../services/uploads.ts';
import type { UploadKind, UploadRecord } from '../types.ts';
import { detectFileType, MAX_FILE_BYTES } from '../utils/fileType.ts';
import { HttpError, route } from '../utils/http.ts';
import { errorFields, logger } from '../utils/logger.ts';

const router = express.Router();
export default router;

// Kept in memory only for as long as it takes to check and store, so nothing private touches the disk
const receiveFile = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 5, fieldSize: 1000 },
}).single('file');

const requireStorage: express.RequestHandler = (_req, res, next) => {
  if (isCloudinaryConfigured()) return next();
  res.status(503).json({ error: 'File storage is not set up on the server yet.' });
};

const describe = ({ id, kind, mimeType, bytes, fileName, createdAt }: UploadRecord) => ({
  id,
  kind,
  mimeType,
  bytes,
  fileName,
  createdAt,
});

function uploadRoute(kind: UploadKind) {
  return route(
    async (req, res) => {
      const { file } = req;
      if (!file) throw new HttpError(400, 'Please choose a file to upload.');
      const detected = detectFileType(file.buffer);
      if (!detected || (kind === 'profile' && detected.mimeType === 'application/pdf')) {
        throw new HttpError(
          415,
          kind === 'profile' ? 'Please use a JPG, PNG or WebP photo.' : 'Please use a PDF, JPG, PNG or WebP file.',
        );
      }
      const patientId = getPatientId(req);
      // Browsers send the name as bytes that Multer reads as Latin-1, which garbles Gujarati and Hindi
      const fileName = Buffer.from(file.originalname, 'latin1').toString('utf8');
      let upload: UploadRecord;
      try {
        upload = await storeUpload(patientId, kind, file.buffer, detected, fileName);
        if (kind === 'profile') await useAsProfilePhoto(patientId, upload.id);
      } catch (err) {
        logger.error('upload_not_stored', { requestId: req.requestId, kind, ...errorFields(err) });
        throw new HttpError(502, 'The file could not be stored. Please try again.');
      }
      res.status(201).json({ upload: describe(upload) });
    },
    { retry: false },
  );
}

for (const kind of ['report', 'prescription', 'profile', 'attachment'] as const) {
  router.post(`/uploads/${kind}`, requireStorage, receiveFile, uploadRoute(kind));
}

router.get(
  '/uploads',
  route(async (req, res) => {
    const uploads = await findRecords('uploads', { patientId: getPatientId(req) }, 200);
    res.json({ uploads: uploads.map(describe) });
  }),
);

/** A link that opens one of the patient's own files for the next few minutes. */
router.get(
  '/uploads/:id/access',
  requireStorage,
  route(async (req, res) => {
    const [upload] = await findRecords('uploads', { _id: req.params.id, patientId: getPatientId(req) });
    if (!upload) return res.status(404).json({ error: 'File not found.' });
    res.json({ ...createAccessLink(upload), fileName: upload.fileName, mimeType: upload.mimeType });
  }),
);

router.delete(
  '/uploads/:id',
  route(async (req, res) => {
    const patientId = getPatientId(req);
    const store = await loadForPatient(
      patientId,
      [['uploads', { _id: req.params.id }], 'medicalReports', 'prescriptions', 'patientProfiles'],
      ['auditLogs'],
    );
    if (store.uploads.length === 0) return res.status(404).json({ error: 'File not found.' });
    // Analysed results stay, without a link to a file that will no longer exist
    for (const record of [...store.medicalReports, ...store.prescriptions]) {
      if (record.uploadId === req.params.id) delete record.uploadId;
    }
    const profile = store.patientProfiles[patientId];
    if (profile?.photoUploadId === req.params.id) delete profile.photoUploadId;
    addAuditLog(store, 'patient', 'Patient', 'FILE_DELETE', patientId, 'Deleted an uploaded file');
    await store.save();
    await removeUpload(patientId, req.params.id);
    res.json({ ok: true });
  }),
);
