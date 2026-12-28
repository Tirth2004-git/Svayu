# Data relationships

Phase 2 design, 28 December 2026. Relations come from the current models. New ones are marked.

## 1. The main idea

One id connects a person's data. A patient's `users._id` is also their `patients._id`, the `patientId` on every health
record, and the `familyGroupId` of the family they own. **This id must never change.**

## 2. Patient records

```mermaid
erDiagram
  users ||--o| patients : "same id"
  patients ||--o{ medical_reports : has
  patients ||--o{ prescriptions : has
  patients ||--o{ medicines : takes
  patients ||--o{ vitals : has
  patients ||--o{ symptom_records : has
  patients ||--o{ timeline_events : has
  patients ||--o{ doctor_summaries : has
  patients ||--o{ uploads : owns
  uploads |o--o| medical_reports : "original file"
  uploads |o--o| prescriptions : "original file"
  medicines ||--o{ medication_logs : "dose answers"
  prescriptions |o--o{ medicines : "new link"
```

## 3. Doctors

```mermaid
erDiagram
  patients ||--o{ doctor_grants : gives
  users ||--o{ doctor_grants : "doctor receives"
  users |o--o{ doctor_summaries : "doctor reviews"
```

`doctor_grants` joins patients and doctors, many to many. A pair can exist only once.

## 4. Family

```mermaid
erDiagram
  patients ||--o{ family_members : invites
  family_members ||--o{ family_devices : uses
  family_members ||--o{ family_medicines : takes
  family_members ||--o{ otps : "signs in with"
  family_medicines ||--o{ family_dose_logs : "dose answers"
  family_members ||--o{ family_deliveries : receives
```

A family member has no `users` account. They sign in with a phone code and have an identity of the form
`fusr-<member id>`, kept in `linkedUserId`. One phone number may belong to several families (see B9).

## 5. Reminders and nutrition

```mermaid
erDiagram
  patients ||--o| notification_preferences : has
  patients ||--o| water_configs : has
  patients ||--o{ water_logs : has
  patients ||--o{ diet_reminders : has
  diet_reminders ||--o{ diet_reminder_logs : answers
  patients ||--o{ push_subscriptions : "devices"
  push_subscriptions ||--o{ push_deliveries : receives
  medicines ||--o{ push_deliveries : about
  patients ||--o| nutrition_preferences : has
  patients ||--o{ food_logs : eats
  patients ||--o{ diet_plans : has
  patients ||--o{ custom_recipes : writes
  custom_recipes ||--|| foods : "private entry"
```

## 6. Every reference

| From | To | Kind | If the target is gone |
| --- | --- | --- | --- |
| `patients._id` | `users` | One to one | The account is erased, and the profile with it |
| `patientId` on 21 collections | `patients` | Many to one | Erased together |
| `foods.ownerId` | `patients` | Many to one, optional | Erased together. Empty means public |
| `doctor_grants.doctorUserId` | `users` | Many to one | The grant gives no access |
| `doctor_summaries.reviewedByDoctorId` | `users` | Many to one, optional | The review date stays |
| `medical_reports.uploadId`, `prescriptions.uploadId` | `uploads` | One to one, optional | The link is cleared, the result stays |
| `medication_logs.medicineId` | `medicines` | Many to one | The log stays and keeps the medicine's name |
| `diet_reminder_logs.reminderId` | `diet_reminders` | Many to one | The log stays and keeps the label |
| `push_deliveries.medicineId` | `medicines` | Many to one | Removed automatically after 3 days |
| `push_deliveries.subscriptionId` | `push_subscriptions` | Many to one | Same |
| `familyGroupId` on 4 collections | `patients` | Many to one | Erased together |
| `family_members.ownerUserId` | `users` | Many to one | Erased together |
| `memberId` on 5 collections | `family_members` | Many to one | Erased with the family group |
| `family_dose_logs.medicineId` | `family_medicines` | Many to one | The log keeps the name and dose |
| `custom_recipes.ingredients.foodId`, `nutrition_preferences.favouriteFoodIds` | `foods` | Many to many | Recipes keep copied values. A missing favourite is ignored |
| `patients.photoUploadId` **(new)** | `uploads` | One to one, optional | The link is cleared |
| `medicines.prescriptionId` **(new)** | `prescriptions` | Many to one, optional | The link is cleared. The medicine stays |
| `audit_logs.actorId`, `audit_logs.patientId` **(new)** | `users`, `family_members`, `patients` | Many to one, optional | Entries stay, except after an erasure |

## 7. What deletion does

| Action | Result |
| --- | --- |
| Delete a medicine | It disappears. Its dose history stays, so reports remain correct |
| Stop a medicine | It stays, marked `discontinued`. Better than deleting for anything really taken |
| Delete a report or prescription | Its stored file is deleted as well |
| Delete an upload | The file is deleted. The analysed report stays without a file |
| Delete a recipe | The recipe and its private entry in `foods` go together |
| Remove a doctor | The grant is deleted. Access ends at the next request |
| Revoke a family member | The member is kept as `revoked`, all sharing is switched off, and live connections close |
| Erase my data | The account goes first, then every collection by owner, the family group, files, and audit entries about them. One entry with no name remains |

Erasure searches by `patientId`, `ownerId`, `familyGroupId`, `memberId` and `userId`. **Any new collection must carry one
of these, or it would be missed.** The new `audit_logs.patientId` must be added to the audit part of the erasure.

Records in other people's data are not removed. For example, an erased patient who was a member of someone else's
family remains there until that owner or the member removes it.

## 8. Embedded or linked

| Embedded in the parent | Why |
| --- | --- |
| Lab rows in a report | Always read with it. Small and fixed |
| Medicines in a prescription | A copy of the paper. Must not change when a medicine is edited |
| Ingredients in a recipe | Nutrition values are copied, so the total stays reproducible |
| Weeks and meals in a diet plan | Read and shown as one plan |
| Consent switches in a family member | Must be read together with the member, every time |
| Reminder times in a medicine | One source for when a dose is due |

| Linked | Why |
| --- | --- |
| Vitals, logs, timeline | They grow for years. A MongoDB document has a 16 MB limit |
| Uploads | Shared by several features, each with its own deletion steps |
| Doctor grants | Looked up from both sides |

## 9. Data that exists twice on purpose

| Copy | Keep it correct by |
| --- | --- |
| Recipe in `custom_recipes` and `foods` | Writing both in one transaction |
| Water in `water_logs` and `food_logs` | One service, `water.record`, that updates both and replaces the earlier entry. This fixes B7 and B8 |
| Medicine name in dose logs | Never updated. It shows what the medicine was called then |
| Height and weight in `patients` and `vitals` | A new reading updates the profile. Editing the profile does not add a reading |
| First week of a diet plan in `days` and `weeks` | One function changes both |

## 10. Unique rules

These prevent double records even when two requests arrive together.

| Collection | Only one per |
| --- | --- |
| `users` | Email |
| `doctor_grants` | Patient and doctor |
| `medication_logs` | Patient, medicine, day and time |
| `diet_reminder_logs` | Patient, day and reminder |
| `water_logs` | Patient, day and time |
| `family_members` | Family and phone, while invited |
| `family_dose_logs` | Member, medicine, day and time |
| `family_deliveries` | Alert key |
| `push_subscriptions` | Device address |
