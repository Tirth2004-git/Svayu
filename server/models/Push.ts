import { Schema } from 'mongoose';
import { defineModel, EXPIRES, patientRef, requiredText, SLOTS, text } from './shared.ts';

const keys = new Schema({ p256dh: requiredText, auth: requiredText }, { _id: false, strict: 'throw' });

export const PushSubscription = defineModel(
  'PushSubscription',
  'push_subscriptions',
  {
    id: requiredText,
    patientId: patientRef,
    endpoint: requiredText,
    endpointLookup: text,
    keys: { type: keys, required: true },
    createdAt: text,
    lastSeenAt: text,
  },
  [[{ endpointLookup: 1 }, { unique: true }], [{ patientId: 1 }]],
);

export const PushDelivery = defineModel(
  'PushDelivery',
  'push_deliveries',
  {
    key: requiredText,
    subscriptionId: { type: String, ref: 'PushSubscription', required: true },
    patientId: patientRef,
    medicineId: { type: String, ref: 'Medicine', required: true },
    slot: { type: String, enum: SLOTS },
    reminderTime: text,
    date: text,
    tokenHash: requiredText,
    usedAction: text,
    status: { type: String, enum: ['retry', 'sent', 'failed'], required: true },
    attempts: Number,
    nextAttemptAt: Number,
    createdAt: Number,
  },
  [[{ tokenHash: 1 }], [{ patientId: 1 }], [{ subscriptionId: 1, createdAt: -1 }], EXPIRES],
);
