# Profile, privacy and account

The page has ten sections: overview, personal, contact, address, emergency contact, medical, privacy and consent,
doctor access, account security, data management. The code is in `src/components/profile/`, `ProfileView.tsx` and
`DoctorAccessPanel.tsx`; the words in all three languages are in `src/lib/profileI18n.ts`.

## Rules

- Age is worked out from the date of birth by the server. A client cannot set it.
- Gender, blood group, allergies and conditions are never assumed. Empty means "not entered".
- 108 is refused as a personal emergency contact.
- All five consent switches are off for a new patient. A change counts at once and is saved with its time.
- A doctor sees a kind of record only when the patient granted it to that doctor **and** the matching switch is on.
- Changing a password signs out all other devices. Erasing needs the password, a code when two-factor is on, and the
  word DELETE. It also deletes the account.

## API

| Endpoint | Purpose |
| --- | --- |
| `PUT /api/patient/profile` | Save changed fields. Errors name the `field`. |
| `GET /api/patient/photo` | The photo, for its owner only |
| `GET /api/patient/privacy-history` | Consent changes, grants and doctor visits |
| `GET/POST /api/patient/doctors`, `PATCH/DELETE /api/patient/doctors/:id` | List, grant, change, revoke |
| `DELETE /api/patient/data` | Body `{password, code?, confirm: "DELETE"}` |
| `GET /api/locations/countries`, `/states`, `/states/:s/districts`, `…/:d/talukas`, `…/:t/places`, `/pincodes/:pin` | Address lists |
| `GET /api/account/email`, `POST …/send-code`, `POST …/confirm` | Whether the email is verified; a 6-digit code by email |
| `POST /api/account/password` | Returns a new `token` |
| `GET /api/account/sessions`, `DELETE …/:id`, `POST …/end-all` | Signed-in devices |
| `GET /api/account/two-factor`, `POST …/start`, `/confirm`, `/disable` | Authenticator codes |
| `GET /api/account/export/all`, `/reports`, `/vitals` | JSON and CSV downloads |
| `POST /api/auth/login` | Answers `{twoFactorRequired: true}` until a `code` is sent |

## Location data

Source: Local Government Directory, Government of India, as of 8 December 2026: 36 states and union territories,
788 districts, 7,181 talukas, 678,823 places and 17,869 PIN codes. It is stored in `server/locations/directory` and
rebuilt with `scripts/build-locations.mjs`. Nothing is asked of another service while the app runs.

PIN codes: All India Pincode Directory, Department of Posts (data.gov.in), copy of July 2026: 165,446 post offices and
19,488 PIN codes, rebuilt with `scripts/build-post-offices.mjs`. It came from a public copy, compared with the official
service for 30 PIN codes without a difference. `/pincodes/:pin` answers `{postOffices, matches}`.

- With more than one locality the patient chooses; nothing is picked for them.
- A part of an address without a code was typed by hand. The state is still checked against the PIN code.
- Post offices whose state cannot be determined from the sources are left out. About a fifth (22%) have no taluka.
- Addresses outside India are plain text.

## Known limits

- The sign-in email cannot be changed on this page.
- A doctor gives a specialization when registering and cannot change it later.
- The export lists reports but does not contain the original files.
