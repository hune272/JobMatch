# Ce conține fiecare etapă

Detaliile tehnice ale etapelor (rezumatul e în [CHANGELOG.md](../CHANGELOG.md)).

## M0

- `apps/api`: `POST /auth/login`, `POST /auth/refresh`, `GET /me`, `GET /health`; guard JWT global
  (publice doar `/health`, `/auth/*` și `/api/docs`); parole hash-uite cu bcrypt; un singur cont,
  fără înregistrare publică.
- `apps/web`: pagină de login, rute protejate, layout cu sidebar pentru cele 8 ecrane (placeholder),
  indicator de stare API.
- `apps/worker`: coadă BullMQ demo (`ping` → `pong`).
- `packages/shared`: scheme Zod comune (health, login, tokenuri, `/me`).
- CI: lint, build și teste la fiecare push / PR pe `main`.

## M1

- **Upload CV** (`POST /resumes`, PDF sau DOCX, max 5 MB): tipul se verifică după conținut, textul
  se extrage cu pdf-parse / mammoth, fișierul rămâne local în `.data/uploads`, fiecare upload e o
  versiune nouă. Parsarea pleacă într-o coadă BullMQ (`resume.parse`).
- **Parsare în worker** printr-un strat `AiProvider` (implementat cu Ollama): `qwen2.5:7b` cu output
  JSON structurat (schema Zod → JSON Schema), temperatură mică, o reîncercare de reparare dacă
  JSON-ul nu e valid. Promptul interzice datele inventate; un skill fără dovadă în textul CV-ului e
  eliminat. La final se calculează embedding-ul profilului cu `bge-m3` (pentru M3).
- **Taxonomie de ~160 de skilluri** cu aliasuri (colecția `skills`) și normalizator: „React.js” →
  React, „Nest” → NestJS, „OPC-UA” → OPC UA; skillurile necunoscute rămân, marcate.
- **Profil**: `GET /me/profile`, `PATCH /resumes/:id/parsed`, `POST /resumes/:id/confirm` (un singur
  profil confirmat activ), istoricul versiunilor; **preferințe** cu `PATCH /me/preferences`
  (implicit Cluj-Napoca + Remote, internship + junior, cu „mod extins”).
- **Web**: Onboarding cu drag & drop și starea parsării, Profil editabil (skilluri pe categorii cu
  dovada din CV, experiență, proiecte, educație, limbi, roluri), Setări cu preferințele.
- Pe CPU (Docker Desktop, fără GPU) un CV de o pagină se parsează în ~4–6 minute.

## M2

- **Conectori** pentru job board-urile publice Greenhouse, Lever (SUA și UE), Ashby, SmartRecruiters
  și Recruitee, câte unul per companie urmărită, plus Arbeitnow, Remotive (cu link înapoi și numele
  sursei pe fiecare job) și Jooble (doar cu `JOOBLE_API_KEY`). Toate trec printr-un singur client HTTP:
  User-Agent care identifică aplicația, pauză între cereri pe același site, cache în Redis (6h) și
  robots.txt respectat. Remotive și SmartRecruiters interzic API-ul în robots.txt, așa că sunt oprite
  implicit; `STRICT_ROBOTS=false` în `.env` le pornește (vezi `docs/spec.md`).
- **Companii urmărite** (`POST /companies/follow` cu nume sau link de cariere): worker-ul găsește
  ATS-ul din link, din linkurile de pe pagina de cariere sau încercând numele firmei la fiecare ATS.
- **Ingest**: normalizare la un format comun, skilluri găsite cu taxonomia, deduplicare după
  companie + titlu + oraș și după similaritatea embeddings (`bge-m3`), joburile închise marcate
  expirate (nu șterse). Joburile potrivite preferințelor (rol tehnic, nu senior, Cluj / România /
  remote) trec prin `qwen2.5:7b` pentru cerințe: must-have, nice-to-have, ani, nivel, limbi.
- **Programare**: toate sursele rulează la 6 ore (BullMQ job scheduler), plus „Rulează acum” din
  Setări; fiecare rulare e salvată în `sourceRuns`.
- **Import manual** (`POST /jobs/import`): link sau text lipit. Pentru LinkedIn, eJobs și BestJobs
  aplicația nu accesează pagina: lipești textul.
- **API**: `GET /jobs` cu filtrele din specificație (`q`, `city`, `remote`, `seniority`,
  `skills`, `source`, `company`, `postedAfter`, `sort`, `page`), `GET /jobs/:id`,
  `GET /sources`, `POST /sources/:name/run`, `GET /sources/runs`, `GET /companies`.
- **Web**: Joburi (filtre în stânga, păstrate în URL, import), Detaliu job (cerințe, descriere, link
  spre original), Setări (companii urmărite, surse și ultima rulare).
- Pe CPU, embeddings durează ~1,5 s per job nou, iar cerințele cu LLM ~2–3 minute per job; de aceea
  LLM-ul rulează doar pe joburile care ți se potrivesc.

## M3

- **Scor 0–100** după formula din specificație: 45% cerințe obligatorii, 15% nice-to-have, 20%
  similaritate profil ↔ job (embeddings `bge-m3`), 10% nivel, 5% locație / remote, 5% limbi.
  Ponderile se schimbă din `MATCH_WEIGHTS`. Dacă lipsește o limbă cerută sau anii de experiență
  sunt mult sub cerință, scorul e limitat la 60.
- **Credit parțial** pentru skilluri apropiate (ex. MySQL când ai SQL), după similaritatea
  embeddings-urilor numelor de skilluri (salvate pe colecția `skills`).
- Cu puține cerințe cunoscute, procentul e temperat: un singur cuvânt cheie potrivit (ex. Git la
  un post de vânzări) nu mai înseamnă 100%.
- **Recalculare automată** (coada `match`): după ce confirmi CV-ul sau schimbi preferințele, la
  joburile noi și când un job primește cerințele de la LLM. Scorurile stau în colecția `matches`.
- **Explicație** în 3–4 propoziții, scrisă de `qwen2.5:7b` când deschizi jobul, doar din profil și
  cerințele jobului. E verificată: o tehnologie inventată, o contradicție („îți lipsește X” când ai
  X), altă limbă sau o limitare a scorului care nu există o trimit înapoi, apoi la un text fix.
- **API**: `GET /matches/:jobId`, `POST /matches/recompute`, `GET /jobs?minScore=&sort=score`,
  `POST /jobs/search/semantic` (Atlas Vector Search pe `jobs.embedding`, cu un text sau cu
  profilul tău).
- **Web**: scorul pe fiecare job, skillurile cerute verde (le ai) / roșu (îți lipsesc), filtru de
  scor minim și sortare după scor, căutare semantică, pe detaliu defalcarea, skillurile apropiate și
  explicația.
- Pe CPU: 968 de joburi se scorează în ~1 s (după embeddings), o explicație durează 20–100 s.

## M4

- **Recomandări** (`GET /recommendations`), din scorurile joburilor active:
  - „Aplică acum”: scor ≥ 60, publicat în ultimele 30 de zile, nicio cerință obligatorie lipsă,
    cel mult 2 nice-to-have lipsă;
  - „Aproape”: joburi din zona ta (similaritate bună) cu 1–2 cerințe obligatorii lipsă, cu ce să
    înveți;
  - „Companii de urmărit”: cel puțin 2 joburi cu scor ≥ 50 la companii pe care nu le urmărești;
  - pragurile sunt în `RECOMMENDATION_RULES` (`packages/shared`).
- **Skill gap** (`GET /recommendations/skill-gaps`): skillurile obligatorii lipsă din joburile din
  zona ta, ponderate cu scorul jobului, cu câte joburi deblochează singure.
- **Plan de învățare** (`GET /skill-gaps/:skill/plan`): link spre documentația oficială (dintr-o
  listă verificată; modelul nu scrie linkuri), pași și o idee de proiect pornind de la proiectele
  tale, scrise de `qwen2.5:7b` și verificate. Marchezi skillul „de învățat / învăț / am învățat”;
  un skill învățat îl adaugi în profil doar după ce confirmi.
- **Tracker** (`/applications`): kanban pe stări (salvat, aplicat, interviu, ofertă, respins), cu
  istoric, date, note. Pe pagina jobului: „Salvează”, „Am aplicat” și **Sugestii CV** (ce skilluri
  și ce experiență să pui în față, din profilul tău, plus ce să nu treci în CV).
- **Căutări salvate** (`/saved-searches`) cu numărul de joburi noi și frecvența alertei; e-mailurile
  vin în M5.
- Pe CPU: recomandările și skill gap-ul răspund în ~0,1 s; un plan sau sugestiile CV durează 1–2
  minute.
