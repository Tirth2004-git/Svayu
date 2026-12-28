# Performance report

Phase 9, 28 December 2026. Measured on the development computer (Windows 11), with the server, MongoDB and the test program sharing it. Atlas adds network time to every request, so repeat this on the real hosting.

Data: 106,890 records. The "very large" patient has 6,000 readings, 8,000 doses, 1,000 reports and 8,000 timeline entries.

## Response time

| Request | Middle | 95% faster than | Size |
|---|---|---|---|
| Dashboard, usual patient | 18 ms | 26 ms | 139 KB |
| Dashboard, very large history | 173 ms | 212 ms | 2,253 KB |
| Reports, page 1 | 11 ms | 22 ms | 245 KB |
| Readings, page 1 | 16 ms | 23 ms | 12 KB |
| Readings, page 120 | 16 ms | 19 ms | 12 KB |
| Hospitals | 2 ms | 2 ms | 12 KB |
| Foods | 4 ms | 5 ms | 32 KB |
| Family overview | 5 ms | 5 ms | under 1 KB |
| Save a reading | 15 ms | 17 ms | 1 KB |
| Sign in | 236 ms | 251 ms | under 1 KB |

Sign-in is slow on purpose: a slow password check makes guessing expensive.

**50 people at once:** 71 dashboards a second, middle 725 ms, 95% under 846 ms, no errors.

## Database

18 kinds of search were examined. All use an index after fix F7. Before it, erasing an account read the whole audit log.

Lists are found by index but sorted in memory: showing 200 of 8,000 doses reads all 8,000. This takes about 15 ms today. An index on `patientId` and `seq` together would avoid it once histories grow much larger.

## Large files

| Test | Result |
|---|---|
| 7 MB report sent to the AI | Accepted, 174 ms plus Gemini's own time |
| 8 MB and more | Refused with "too large. Please use one of up to 7 MB" |
| Ten 9.5 MB uploads at once | All stored in 1.1 s, memory peak 540 MB |

Files are held in memory while they are checked. On hosting with 512 MB, ten large uploads at once could stop the server. Choose at least 1 GB.

## Live updates

290 streams from 29 people stayed open. The dashboard still answered in 14 ms. Each person can hold 10.

## Memory

| Moment | Total |
|---|---|
| Idle | 155 MB |
| Peak, ten large uploads | 540 MB |

Six rounds of 160 streams and 200 dashboards showed no steady growth. Heap after each round: 132, 134, 207, 111, 136, 126 MB. This ran for under a minute, so it cannot rule out a slow leak over days.

## Improvements, in order of value

1. Split the 1,107 KB script (298 KB compressed), so that phones load the first screen faster. The offline copy is 4.5 MB, mostly pictures.
2. Load the dashboard in parts. It sends up to 2,000 entries of each kind on every refresh.
3. Compress API answers, in the app or at the proxy.
4. Add the `patientId` and `seq` index when histories grow.
