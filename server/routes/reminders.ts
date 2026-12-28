import express from 'express';
import { getServerSecurityStatus } from '../config.ts';
import { getPatientId } from '../middleware/auth.ts';
import { loadForPatient } from '../repositories/records.ts';
import { updateDietReminder, syncDietPlan, applySuggestions, recordDietAnswer } from '../services/dietReminders.ts';
import { ensurePatientReminders, REMINDER_SETTINGS } from '../services/patientDefaults.ts';
import { updateReminderSettings } from '../services/reminderSettings.ts';
import { updateWaterSettings, recordWater } from '../services/water.ts';
import { route } from '../utils/http.ts';
import { daysAgo, lastDates } from '../utils/time.ts';
import { updateDietReminderSchema, applySuggestionsSchema, recordDietAnswerSchema, updateWaterSettingsSchema, recordWaterSchema, updateReminderSettingsSchema } from '../validators/reminders.ts';

const router = express.Router();
export default router;

router.put(
  '/reminders/diet/:id',
  route(async (req, res) => {
    const parsed = updateDietReminderSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid diet reminder update.' });
    res.json(await updateDietReminder(getPatientId(req), req.params.id, parsed.data));
  }),
);

router.post(
  '/reminders/diet/sync-plan',
  route(async (req, res) => {
    res.json(await syncDietPlan(getPatientId(req)));
  }),
);

router.post(
  '/reminders/diet/apply-suggestions',
  route(async (req, res) => {
    const parsed = applySuggestionsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please provide valid meal suggestions to add to your timetable.' });
    }
    res.json(await applySuggestions(getPatientId(req), parsed.data));
  }),
);

router.post(
  '/reminders/diet/log',
  route(async (req, res) => {
    const parsed = recordDietAnswerSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid diet reminder log.' });
    res.status(201).json(await recordDietAnswer(getPatientId(req), parsed.data));
  }),
);

router.put(
  '/reminders/water-config',
  route(async (req, res) => {
    const parsed = updateWaterSettingsSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid water reminder settings.' });
    res.json(await updateWaterSettings(getPatientId(req), parsed.data));
  }),
);

router.post(
  '/reminders/water/log',
  route(async (req, res) => {
    const parsed = recordWaterSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid water log.' });
    res.status(201).json(await recordWater(getPatientId(req), parsed.data));
  }),
);

router.put(
  '/reminders/prefs',
  route(async (req, res) => {
    const parsed = updateReminderSettingsSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid notification preferences.' });
    res.json(await updateReminderSettings(getPatientId(req), parsed.data));
  }),
);

router.get(
  '/reminders/security-status',
  route(async (_req, res) => {
    res.json(getServerSecurityStatus());
  }),
);

router.get(
  '/reminders/reports',
  route(async (req, res) => {
    const daysParam = req.query.range === 'monthly' ? 30 : 7;
    const patientId = getPatientId(req);
    const store = await loadForPatient(patientId, [
      ...REMINDER_SETTINGS,
      'medicines',
      ['medicationLogs', { date: { $gte: daysAgo(daysParam) } }],
      ['dietReminderLogs', { date: { $gte: daysAgo(daysParam) } }],
      ['waterLogs', { date: { $gte: daysAgo(daysParam) } }],
    ]);
    const rem = ensurePatientReminders(store, patientId);
    const tz = rem.notificationPrefs.timezone || 'Asia/Kolkata';

    const dateList = lastDates(tz, daysParam);

    const enabledMealsCount = rem.dietReminders.filter((d) => d.enabled).length || 1;
    const activeMeds = store.medicines.filter((m) => !m.discontinued);

    const daily = dateList.map((dateStr) => {
      const medLogs = store.medicationLogs.filter((l) => l.date === dateStr);
      const dietLogs = store.dietReminderLogs.filter((l) => l.date === dateStr);
      const waterLogs = store.waterLogs.filter((l) => l.date === dateStr);

      const medExpected = activeMeds.reduce((sum, m) => {
        if (m.paused) return sum;
        if (m.startDate && dateStr < m.startDate) return sum;
        if (m.endDate && dateStr > m.endDate) return sum;
        return sum + ((m.reminderTimes && m.reminderTimes.length) || m.slots.length || 0);
      }, 0);

      const medTaken = medLogs.filter((l) => l.status === 'taken').length;
      const medMissed = medLogs.filter((l) => l.status === 'missed').length;
      const dietCompleted = dietLogs.filter((l) => l.status === 'completed').length;
      const dietSkipped = dietLogs.filter((l) => l.status === 'skipped' || l.status === 'missed').length;
      const waterCompleted = waterLogs.filter((l) => l.status === 'completed').length;

      return {
        date: dateStr,
        label: dateStr.slice(5), // MM-DD
        medExpected,
        medTaken,
        medMissed,
        medAdherence: medExpected > 0 ? Math.min(100, Math.round((medTaken / medExpected) * 100)) : null,
        dietExpected: enabledMealsCount,
        dietCompleted,
        dietSkipped,
        dietAdherence: Math.min(100, Math.round((dietCompleted / enabledMealsCount) * 100)),
        waterCompleted,
        waterGoal: rem.waterConfig.dailyGoalGlasses,
      };
    });

    res.json({
      range: daysParam === 30 ? 'monthly' : 'weekly',
      daily,
      summary: {
        totalMedTaken: daily.reduce((s, d) => s + d.medTaken, 0),
        totalMedExpected: daily.reduce((s, d) => s + d.medExpected, 0),
        totalDietCompleted: daily.reduce((s, d) => s + d.dietCompleted, 0),
        totalDietExpected: daily.reduce((s, d) => s + d.dietExpected, 0),
        totalWaterGlasses: daily.reduce((s, d) => s + d.waterCompleted, 0),
      },
    });
  }),
);
