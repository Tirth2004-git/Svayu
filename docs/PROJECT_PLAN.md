# Svayu project plan

Updated 29 December 2026. **27 of 51 tasks done, 24 pending.** Tasks differ in size, so this is a count, not a measure of effort.

Tick a task with `[x]` when it is finished, and update the counts.

| Group | Done | Pending |
| --- | --- | --- |
| Features | 13 | 0 |
| Profile, privacy and account | 6 | 0 |
| Foundation | 6 | 0 |
| Do first | 2 | 0 |
| Launch setup | 0 | 7 |
| Code improvements | 0 | 10 |
| Real-world testing | 0 | 2 |
| Expert review | 0 | 5 |
| **Total** | **27** | **24** |

"Done" means built and covered by the project's tests or its QA report. Checked on 29 December: 360 of 360 tests, type check and build pass.

## Done

### Features

- [x] 1. Patient profile
- [x] 2. Medical reports: upload, AI analysis, history
- [x] 3. Medicines and prescription scanning
- [x] 4. Medicine, meal and water reminders
- [x] 5. Nutrition, recipes and diet plans
- [x] 6. Vitals and trends
- [x] 7. Family care: invitations, consent, live updates
- [x] 8. Hospitals, with CSV import and export
- [x] 9. Doctor summaries and timeline
- [x] 10. Patient, doctor and admin portals
- [x] 11. AI assistant with emergency and safety rules
- [x] 12. Health library: 9 illnesses, 8 medicines, 5 lab tests
- [x] 13. Installable app that opens offline

### Profile, privacy and account (not committed yet)

- [x] 14. Address lists for India, with PIN codes
- [x] 15. Email verification by code (sending needs task 28)
- [x] 16. Two-step sign-in
- [x] 17. Signed-in devices and password change
- [x] 18. Five sharing switches, off by default, with history
- [x] 19. Data export, and erasing with password and typed DELETE

### Foundation

- [x] 20. MongoDB backend with encrypted records
- [x] 21. Private file storage in Cloudinary
- [x] 22. Sign-in security and access rules
- [x] 23. Migration script, rehearsed with 669 of 669 records
- [x] 24. Live credentials removed from `.env.example`
- [x] 25. Automated tests, type check and build all pass

### Do first

- [x] 26. Commit the profile, privacy and account work
- [x] 27. Set `APP_URL` in `.env` to the app's own address, `https://svayu.onrender.com`

## Pending

### Launch setup

- [ ] 28. Finish email: the Brevo code is built and tested, but `.env` holds an SMTP key. Put in an API key (`xkeysib-`), then test real delivery. See `EMAIL.md`
- [ ] 29. Optional, later: SMS. Family members now join by email, so launch does not need it
- [ ] 30. Move the JSON data to Atlas, or start with an empty database. The file holds no accounts or health records
- [ ] 31. Host with HTTPS, `NODE_ENV=production`, one proxy and at least 1 GB memory
- [ ] 32. Turn on database backups, practise a restore, and store `HEALTH_DATA_ENCRYPTION_KEY` safely
- [ ] 33. Make the Super Admin and move the saved roles (`AUTHENTICATION_SECURITY.md`, section 8). Then remove `ADMIN_PASSCODE` and the `TEST_ADMIN_` lines from `.env` and the host
- [ ] 34. Replace the Gemini, MongoDB and Cloudinary credentials if the project folder was ever shared while `.env.example` held them

### Code improvements

- [ ] 35. Finish Gujarati and Hindi. The QA report counted about 90 English texts, mostly Reminders and Nutrition; recount Profile, which has changed since
- [ ] 36. Name the fields and buttons that screen readers cannot read. The QA report counted 8; recount Profile
- [ ] 37. Split the 1,216 KB script so phones load faster
- [ ] 38. Load the dashboard in parts and compress API answers
- [ ] 39. Answer "not found" when a report to delete does not exist. Today it says "ok"
- [ ] 40. Check the family invitation code, or stop showing it
- [ ] 41. Give each admin their own sign-in instead of one shared passcode
- [ ] 42. Send meal, water and family reminders while the app is closed
- [ ] 43. Build Bluetooth devices, or remove the "Ready for Bluetooth" text in Vitals
- [ ] 44. Keep rate limits and live updates outside memory. Needed only for more than one server

### Real-world testing

- [ ] 45. Test on real phones, and in Safari and Firefox, including reminders with the app closed
- [ ] 46. Test the whole app with the real Atlas, Cloudinary, email and SMS accounts

### Expert review

- [ ] 47. A doctor reviews the health library, emergency words, vital limits and AI answers
- [ ] 48. A medical translator reviews the Gujarati and Hindi
- [ ] 49. Someone checks the hospital list
- [ ] 50. A lawyer checks India's data protection law, medical device rules, and the Cloudinary and Gemini terms
- [ ] 51. Settle the WHO and A.D.A.M. content licences before commercial use

Details: `QA_TEST_REPORT.md`, `SECURITY_AUDIT.md`, `DEPLOYMENT.md`, `AUTHENTICATION_SECURITY.md`, `MEDICAL_KNOWLEDGE_BASE.md`. Some of their open items have been fixed since they were written.
