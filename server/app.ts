import express from 'express';
import { createFamilyRouter } from './family.ts';
import { getPatientId, guardApi } from './middleware/auth.ts';
import { aiFileLimit, aiLimit, apiLimit, uploadLimit } from './middleware/limits.ts';
import { logRequests, noStore, sameSiteOnly, securityHeaders } from './middleware/security.ts';
import { createPushRouter } from './push.ts';
import accountRoutes from './routes/account.ts';
import adminRoutes from './routes/admin.ts';
import assistantRoutes from './routes/assistant.ts';
import authRoutes from './routes/auth.ts';
import doctorRoutes from './routes/doctor.ts';
import hospitalRoutes from './routes/hospitals.ts';
import knowledgeRoutes from './routes/knowledge.ts';
import locationRoutes from './routes/locations.ts';
import medicineRoutes from './routes/medicines.ts';
import nutritionRoutes from './routes/nutrition.ts';
import patientRoutes from './routes/patient.ts';
import reminderRoutes from './routes/reminders.ts';
import reportRoutes from './routes/reports.ts';
import systemRoutes from './routes/system.ts';
import uploadRoutes from './routes/uploads.ts';
import vitalRoutes from './routes/vitals.ts';
import { handleErrors } from './utils/http.ts';
import { limitAnswerWords } from './utils/wordLimit.ts';

const aiResponseWordLimit: express.RequestHandler = (_req, res, next) => {
  const sendJson = res.json.bind(res);
  res.json = ((body?: unknown) => sendJson(limitAnswerWords(body))) as typeof res.json;
  next();
};

export function createApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1); // One proxy in front, as on Render, Railway or behind Nginx
  app.disable('x-powered-by');
  app.use(logRequests, securityHeaders);

  // Who is asking is settled before a request's body is read
  app.use('/api', noStore, sameSiteOnly, apiLimit, guardApi);
  app.use('/api/ai', aiLimit, aiResponseWordLimit, express.json({ limit: '12mb' }), aiFileLimit); // Photos and PDFs
  app.use('/api/uploads', (req, res, next) => (req.method === 'POST' ? uploadLimit(req, res, next) : next()));
  app.use('/api', express.json({ limit: '3mb' }));

  app.use('/api', [
    systemRoutes,
    authRoutes,
    patientRoutes,
    accountRoutes,
    locationRoutes,
    assistantRoutes,
    reportRoutes,
    knowledgeRoutes,
    medicineRoutes,
    reminderRoutes,
    nutritionRoutes,
    vitalRoutes,
    uploadRoutes,
    hospitalRoutes,
    doctorRoutes,
    adminRoutes,
  ]);
  app.use('/api/family', createFamilyRouter());
  app.use('/api/push', createPushRouter(getPatientId)); // Reminders that arrive while the app is closed

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });
  app.use('/api', handleErrors);
  return app;
}
