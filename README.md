# JobMatch

[![CI](https://github.com/hune272/jobmatch/actions/workflows/ci.yml/badge.svg)](https://github.com/hune272/jobmatch/actions/workflows/ci.yml)

**Aplicație web care pornește de la CV-ul tău, adună joburi din surse publice legale, le
ordonează după cât de bine ți se potrivesc și îți spune ce să înveți ca să crești potrivirea.**

> Status: **M0 – Fundație** gata; **M1 – CV și profil** în PR (upload CV, parsare locală cu Ollama,
> profil editabil și confirmat, preferințe).
> Specificația completă: [JobMatch – specificație](https://claude.ai/artifact/589J9oSc87D3Eae7QFNhND)
> · rezumat în [docs/spec.md](docs/spec.md).

---

## Problema

Când cauți primul job (internship / junior), joburile sunt împrăștiate pe zeci de site-uri și pagini
de cariere. Nu știi repede la care merită să aplici, ce îți lipsește pentru celelalte și ce să înveți
mai întâi. JobMatch rezolvă asta pornind de la un singur lucru: **profilul tău, extras din CV și
confirmat de tine**.

Ideea a pornit de la nevoia de a avea un instrument care face această triere în locul meu, așa că
am decis să-l construiesc.

## Faza 1 – fără agenți (tu decizi și aplici)

| Modul                          | Ce face                                                                                                                                                                                                |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **CV și profil**               | Upload PDF/DOCX, extragere cu LLM (output JSON validat): skilluri cu nivel, experiență, proiecte, educație, limbi. Skillurile se normalizează („React.js” = „React”). Confirmi sau corectezi profilul. |
| **Colectare joburi**           | Conectori rulați la 6h + import manual (link sau text). Normalizare, extragere cerințe (must / nice-to-have), deduplicare, joburile expirate sunt marcate, nu șterse.                                  |
| **Căutare și filtre**          | Oraș, remote/hibrid, nivel, tehnologii, dată, sursă, scor minim; căutare text + semantică (Atlas Vector Search). Implicit: Cluj + remote, internship și junior.                                        |
| **Scor de potrivire explicat** | Scor 0–100 per job cu defalcare (skilluri potrivite / lipsă, nivel, locație, limbă) și o explicație scurtă bazată doar pe datele extrase.                                                              |
| **Recomandări și skill gap**   | „Aplică acum”, „Aproape” (lipsesc 1–2 skilluri), raport de goluri ordonat după câte joburi deblochează, cu resurse și o idee de proiect mic.                                                           |
| **Tracker de aplicări**        | Kanban: salvat → aplicat → interviu → ofertă / respins, cu note și date.                                                                                                                               |

Ecranele: Onboarding · Profil · Joburi · Detaliu job · Recomandări · Skill gap · Tracker · Setări.

## Faza 2 – sistem multi-agent, cu aprobare umană

Faza 2 refolosește tot din faza 1 (conectori, scor, profil) ca unelte pentru agenți.
**Agenții pregătesc, tu aprobi, abia apoi se trimite ceva.**

```mermaid
flowchart LR
  P[Planificator] --> C[Căutător joburi] --> E[Evaluator]
  E -- potrivire mare --> A[Pregătitor aplicație]
  E -- lipsesc tehnologii --> PP[Planificator proiecte]
  A --> H{{Aprobare umană}}
  PP --> H
  H -- doar dacă e aprobat --> X[Executor]
  X --> J[Jurnal + tracker]
  H -. respins = feedback .-> P
```

Reguli fixe: nicio aplicație și niciun repo nu se creează fără aprobarea ta; agentul nu inventează
experiență (totul are sursă în profilul confirmat); nu ocolește CAPTCHA și nu automatizează site-uri
care interzic boții (acolo doar precompletează); limită zilnică de aplicări, buton de oprire global,
jurnal complet al fiecărui pas.

## Surse de joburi (doar legale)

„Orice site” nu se poate face legal. JobMatch folosește un strat de **conectori**, câte un modul per
sursă, ușor de pornit sau oprit:

| Sursă                                                          | Acces                                        | Note                                                                  |
| -------------------------------------------------------------- | -------------------------------------------- | --------------------------------------------------------------------- |
| **Greenhouse, Lever, Ashby, SmartRecruiters, Recruitee** (ATS) | Endpointuri publice de job board, fără cheie | Sursa principală: lista ta de companii urmărite, ATS detectat automat |
| **Arbeitnow**                                                  | API public, fără cheie                       | Europa / remote                                                       |
| **Remotive**                                                   | API public, fără cheie                       | Cu link înapoi și „Remotive” menționat ca sursă                       |
| **Jooble**                                                     | REST API cu cheie                            | Acoperă România (ro.jooble.org)                                       |
| **Import manual**                                              | Lipești un link sau textul jobului           | Pentru orice site, inclusiv LinkedIn / eJobs / BestJobs               |

**Fără scraping** pentru LinkedIn, eJobs sau BestJobs: termenii lor interzic extragerea automată, așa
că acolo există doar import manual. Conectorii respectă `robots.txt` și limitele de rată, folosesc
cache 6–24h, păstrează linkul original și sursa pe fiecare job și nu redistribuie datele public.

## Stack și arhitectură

| Strat    | Alegere                                                                                                                        |
| -------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Monorepo | pnpm workspaces, TypeScript peste tot, Node.js 24                                                                              |
| Frontend | React + Vite, React Router, TanStack Query, Tailwind CSS v4 + shadcn/ui, Zod                                                   |
| Backend  | NestJS (REST, Swagger la `/api/docs`), Mongoose, JWT (access + refresh)                                                        |
| Cozi     | BullMQ + Redis (worker NestJS separat)                                                                                         |
| Date     | MongoDB (imaginea `mongodb-atlas-local`, cu Atlas Vector Search local)                                                         |
| AI       | Modele gratuite, locale, prin Ollama: LLM 7–8B (ex. Qwen 2.5) + `bge-m3` pentru embeddings, în spatele unui strat `AiProvider` |
| Teste    | Jest + Supertest (API), Vitest + Testing Library (web), Playwright (e2e, mai târziu)                                           |
| Infra    | Docker Compose local, GitHub Actions; Kubernetes local cu k3d, demo public pe k3s (Oracle Always Free)                         |

```mermaid
flowchart LR
  W[Web React<br/>Vite · TanStack Query · shadcn/ui] -->|REST + JWT| A[API NestJS<br/>auth · resumes · jobs · matches]
  A --> M[(MongoDB<br/>date + Vector Search)]
  A -->|pune sarcini în coadă| Q[(Redis + BullMQ)]
  Q --> K[Worker NestJS<br/>conectori · parsare CV · scor]
  S[Surse de joburi<br/>ATS publice · Arbeitnow · Remotive · Jooble · import] --> K
  K --> M
  K --> L[Ollama<br/>LLM + embeddings]
  A --> F[Stocare fișiere<br/>CV-uri criptate]
```

API-ul răspunde repede și pune munca grea în cozi; workerii parsează CV-ul, colectează joburi,
calculează embeddings și scoruri, apoi scriu în MongoDB.

## Model de date (MongoDB)

| Colecție        | Ce ține                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------- |
| `users`         | email, passwordHash, preferințe (orașe, mod de lucru, nivel, salariu minim, limbi)          |
| `resumes`       | text brut, profil extras (skilluri cu dovadă, experiență, proiecte), status, versiune       |
| `skills`        | taxonomie: nume canonic, aliasuri, categorie, embedding                                     |
| `jobs`          | sursă, url, companie, titlu, locație, nivel, cerințe must / nice, fingerprint, embedding    |
| `companies`     | companii urmărite, URL cariere, ATS detectat                                                |
| `matches`       | scor + defalcare per (utilizator, job, versiune CV), skilluri potrivite / lipsă, explicație |
| `applications`  | status, note, istoric                                                                       |
| `savedSearches` | filtre + frecvența alertelor                                                                |
| `sourceRuns`    | jurnal per rulare de conector (preluate, inserate, erori)                                   |

Faza 2 adaugă `agentRuns`, `approvals` și `projectPlans`.

## Scorul de potrivire

Reguli deterministe (transparente, ieftine) + similaritate semantică. **LLM-ul doar explică, nu
decide scorul.**

```
scor = 100 · (0.45·S_must + 0.15·S_nice + 0.20·S_sem + 0.10·S_level + 0.05·S_loc + 0.05·S_lang)
```

- `S_must`, `S_nice` – fracțiunea de skilluri cerute pe care le ai (un skill înrudit primește credit
  parțial prin similaritatea embeddings);
- `S_sem` – similaritatea cosinus între profil și job;
- `S_level` – nivelul cerut vs. experiența ta (senior ≈ 0);
- `S_loc`, `S_lang` – oraș / remote și limbile cerute vs. preferințele tale.

Un must-have „blocant” lipsă (ex. limbă, mulți ani de experiență) plafonează scorul la 60.
Ponderile stau în config.

## Plan pe etape

- [x] **M0 · Fundație** – monorepo, Docker Compose, CI cu GitHub Actions, auth JWT, schelet UI
- [ ] **M1 · CV și profil** _(în PR)_ – upload PDF/DOCX, parsare LLM, normalizare skilluri, ecran de confirmare
- [ ] **M2 · Colectare joburi** _(în PR)_ – conectori ATS, Arbeitnow, Remotive, import manual, dedup, listă cu filtre
- [ ] **M3 · Scor de potrivire** _(în PR)_ – embeddings + Vector Search, scor 0–100 cu defalcare, explicație RAG _(MVP)_
- [ ] **M4 · Recomandări** _(în lucru, local)_ – Aplică acum / Aproape, raport skill gap + proiecte, tracker de aplicări
- [ ] **M5 · Publicare** – deploy + manifeste K8s, alerte email, teste e2e, demo

Ce conține M0 concret:

- `apps/api`: `POST /auth/login`, `POST /auth/refresh`, `GET /me`, `GET /health`; guard JWT global
  (publice doar `/health`, `/auth/*` și `/api/docs`); parole hash-uite cu bcrypt; un singur cont,
  fără înregistrare publică.
- `apps/web`: pagină de login, rute protejate, layout cu sidebar pentru cele 8 ecrane (placeholder),
  indicator de stare API.
- `apps/worker`: coadă BullMQ demo (`ping` → `pong`).
- `packages/shared`: scheme Zod comune (health, login, tokenuri, `/me`).
- CI: lint, build și teste la fiecare push / PR pe `main`.

Ce conține M1:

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

Ce conține M2:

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

Ce conține M3:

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

Ce conține M4 (în lucru):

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

## Rulare locală (Windows)

**Cerințe:** Node.js 24, Git, Docker Desktop pornit. pnpm vine prin corepack (nu e nevoie de drepturi
de admin).

```powershell
git clone https://github.com/hune272/jobmatch.git
cd jobmatch
.\scripts\setup.ps1      # o singură dată: pnpm în .data\bin, .env din .env.example, install + build
```

Editează `.env`:

- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` – secrete lungi, aleatorii
  (`node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`);
- `ADMIN_EMAIL`, `ADMIN_PASSWORD` – singurul cont al aplicației.

```powershell
.\scripts\dev.ps1          # Docker (mongo, redis) + api, worker, web în mod watch
.\scripts\dev.ps1 -Ollama  # și containerul Ollama
```

Contul din `.env` se creează automat la pornirea API-ului dacă nu există. Ca să-l creezi sau să-i
resetezi parola manual (cu Mongo pornit și API-ul construit):

```powershell
pnpm --filter @jobmatch/api seed:user
```

| Ce         | URL                                 |
| ---------- | ----------------------------------- |
| Web        | http://localhost:5173               |
| API health | http://localhost:3000/api/v1/health |
| Swagger    | http://localhost:3000/api/docs      |

Parsarea CV-ului are nevoie de Ollama (`.\scripts\dev.ps1 -Ollama`). Modele (o singură dată, după ce
pornește containerul):
`docker exec jobmatch-ollama-1 ollama pull qwen2.5:7b` și `docker exec jobmatch-ollama-1 ollama pull bge-m3`.

Comenzi de la rădăcină: `pnpm dev | build | test | lint | format`.

## Structura repo-ului

```
apps/
  api/        NestJS: REST, auth JWT, Mongoose, Swagger
  web/        React + Vite: UI, rute, shadcn/ui
  worker/     NestJS: cozi BullMQ (conectori, parsare, scor)
packages/
  shared/     scheme Zod și tipuri comune
infra/
  docker/     docker-compose.yml (mongo, redis, ollama)
  k8s/        manifeste Kubernetes (planificat)
docs/         specificație, decizii (ADR), notițe
scripts/      setup.ps1, dev.ps1, reset-data.ps1
.github/      CI (GitHub Actions)
.data/        date locale, ignorate de git: mongo, redis, ollama, pnpm store
```

## Confidențialitate

Aplicația e pentru uz personal, cu un singur cont. Secretele stau doar în variabile de mediu
(`.env` nu e comis), CV-urile vor fi criptate la rest, iar ștergerea contului șterge toate datele.
