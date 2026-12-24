# JobMatch

[![CI](https://github.com/hune272/jobmatch/actions/workflows/ci.yml/badge.svg)](https://github.com/hune272/jobmatch/actions/workflows/ci.yml)

**Aplicație web care pornește de la CV-ul tău, adună joburi din surse publice legale, le
ordonează după cât de bine ți se potrivesc și îți spune ce să înveți ca să crești potrivirea.**

> **Status:** **faza 1 completă**, în așteptarea merge-ului (PR-uri stivuite #1 → #5, plus
> branch-ul `feat/phase1-complete`). Auditul punct cu punct față de spec și rularea reală cu
> Ollama: [docs/phase1-audit.md](docs/phase1-audit.md). Istoricul pe etape: [CHANGELOG.md](CHANGELOG.md).
> Specificația completă: [JobMatch – specificație](https://claude.ai/artifact/589J9oSc87D3Eae7QFNhND)
> · rezumat și abateri în [docs/spec.md](docs/spec.md).

| Recomandări                                                                                     | Detaliu job                                                                                                              |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| ![Recomandări: Aplică acum, Aproape, Companii de urmărit](docs/screenshots/recommendations.png) | ![Detaliu job: scor 79 cu defalcarea pe cerințe, similaritate, nivel, locație și limbi](docs/screenshots/job-detail.png) |
| **Joburi**                                                                                      | **Tracker**                                                                                                              |
| ![Lista de joburi cu filtre și scorul fiecărui job](docs/screenshots/jobs.png)                  | ![Tracker kanban: salvat, aplicat, interviu, ofertă, respins](docs/screenshots/tracker.png)                              |
| **Profil** (extras din CV, confirmat de tine)                                                   | **Skill gap**                                                                                                            |
| ![Profilul extras din CV, cu skilluri pe categorii](docs/screenshots/profile.png)               | ![Skillurile care lipsesc, după câte joburi deblochează](docs/screenshots/skill-gap.png)                                 |

<sub>Capturi din aplicația pornită local cu date demonstrative (CV de test, joburi și companii
inventate, AI simulat); se refac cu `pnpm --filter @jobmatch/e2e screenshots`.</sub>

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

| Strat    | Alegere                                                                                                                            |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Monorepo | pnpm workspaces, TypeScript peste tot, Node.js 24                                                                                  |
| Frontend | React + Vite, React Router, TanStack Query, Tailwind CSS v4 + shadcn/ui, Zod                                                       |
| Backend  | NestJS (REST, Swagger la `/api/docs`), Mongoose, JWT (access + refresh)                                                            |
| Cozi     | BullMQ + Redis (worker NestJS separat)                                                                                             |
| Date     | MongoDB (imaginea `mongodb-atlas-local`, cu Atlas Vector Search local)                                                             |
| AI       | Modele gratuite, locale, prin Ollama: LLM 7–8B (ex. Qwen 2.5) + `bge-m3` pentru embeddings, în spatele unui strat `AiProvider`     |
| Teste    | Jest + Supertest (API, worker), Vitest + Testing Library (web, shared), Playwright (e2e pe stiva din Docker)                       |
| Infra    | Imagini Docker multi-arch (amd64 + arm64), GitHub Actions + ghcr.io, Kubernetes cu Kustomize: k3d local, k3s pe Oracle Always Free |

```mermaid
flowchart LR
  U((Browser)) --> N[nginx<br/>SPA + proxy /api]
  N --> W[Web React<br/>Vite · TanStack Query · shadcn/ui]
  N -->|REST + JWT| A[API NestJS<br/>auth · CV · joburi · scor · recomandări]
  A --> M[(MongoDB<br/>date + Vector Search)]
  A -->|pune sarcini în coadă| Q[(Redis + BullMQ)]
  Q --> K[Worker NestJS<br/>conectori · parsare CV · scor · alerte]
  S[Surse de joburi<br/>ATS publice · Arbeitnow · Remotive · Jooble · import] --> K
  K --> M
  K --> L[Ollama<br/>LLM + embeddings]
  A --> F[Disc<br/>CV-uri încărcate]
  K --> E[SMTP<br/>Mailpit local]
```

API-ul răspunde repede și pune munca grea în cozi; workerii parsează CV-ul, colectează joburi,
calculează embeddings și scoruri, trimit alertele, apoi scriu în MongoDB. În producție toate
trei rulează ca imagini separate (`api`, `worker`, `web`) din același `Dockerfile`.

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
- [ ] **M3 · Scor de potrivire** _(în PR)_ – embeddings + Vector Search, scor 0–100 cu defalcare, explicație verificată _(MVP)_
- [ ] **M4 · Recomandări** _(în PR)_ – Aplică acum / Aproape, raport skill gap + plan de învățare, tracker, căutări salvate
- [ ] **M5 · Publicare** _(în PR)_ – imagini Docker multi-arch, Kubernetes (k3d / k3s pe Oracle), alerte e-mail, teste e2e
- [ ] **Faza 1 completă** _(branch `feat/phase1-complete`)_ – export și ștergere cont (GDPR), CV-uri criptate pe disc, loguri Pino, salariul minim și tehnologiile de evitat în scor, filtru de salariu, onboarding până la primele joburi cu scor, pornire cu o comandă, 20 de joburi etichetate pentru testul scorului
- [ ] **Faza 2 · Agenți** – planificator, căutător, evaluator, pregătitor de aplicații, toate cu aprobare umană (vezi mai sus)

Ce s-a schimbat la fiecare etapă: [CHANGELOG.md](CHANGELOG.md); detaliile tehnice:
[docs/milestones.md](docs/milestones.md).

**După faza 1 (idei, în ordinea utilității):** backup automat Mongo în cluster; metrici; mai multe
surse legale de joburi pentru România; apoi faza 2.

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

(`setup.ps1` pune singur secretele JWT și `UPLOADS_KEY`, cheia cu care se criptează CV-urile pe disc.)

```powershell
.\scripts\dev.ps1            # totul: Docker (Mongo, Redis, Mailpit, Ollama + modelele) și api, worker, web
.\scripts\dev.ps1 -NoOllama  # fără Ollama (AI_PROVIDER=mock sau un Ollama pornit altundeva)
```

Scriptul îți spune clar dacă Docker nu rulează sau lipsește `.env`. Descarcă modelele Ollama
care lipsesc și pornește Ollama pe GPU-ul NVIDIA când driverul e destul de nou (550+); altfel îți
spune de ce merge pe CPU. Apoi intri pe <http://localhost:5173>. Onboarding-ul te duce prin tot
fluxul: CV → confirmare profil → preferințe → companii urmărite și prima colectare → joburi cu scor.
Pe CPU, analiza unui CV durează 3–6 minute, iar primul scor pentru câteva sute de joburi ~7 minute.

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
| E-mailuri  | http://localhost:8025 (Mailpit)     |

Comenzi de la rădăcină: `pnpm dev | build | test | lint | format | e2e`.

### Toată aplicația din imagini Docker

Fără Node instalat, doar Docker: imaginile se construiesc din `Dockerfile` și pornesc cu Mongo,
Redis și Mailpit.

```powershell
pnpm stack:up      # verifică Docker, construiește imaginile, pornește tot (+ Ollama și modelele)
pnpm stack:down    # oprește
```

| Ce      | URL                              |
| ------- | -------------------------------- |
| Web     | http://localhost:8080            |
| Mailpit | http://localhost:8025 (alertele) |

Folosește `.env` de la rădăcină (alt fișier: `$env:JOBMATCH_ENV_FILE`). Fără Ollama pune
`AI_PROVIDER=mock`: răspunsuri simulate, utile pentru un demo, nu pentru CV-ul tău real.

### Teste

```powershell
pnpm test          # unit + integrare: shared, web, worker, api
pnpm e2e           # Playwright pe stiva din Docker (vezi e2e/README.md)
```

În CI (GitHub Actions) rulează la fiecare PR: lint, build, teste, e2e cu AI simulat, validarea
manifestelor Kubernetes și build-ul imaginilor pentru amd64 + arm64.

## Deploy

- **Imagini:** `git tag v0.5.0 && git push origin v0.5.0` → workflow-ul `Images` publică
  `ghcr.io/hune272/jobmatch-{api,worker,web}` (amd64 + arm64). Fără tag nu se publică nimic.
- **Kubernetes:** [infra/k8s/README.md](infra/k8s/README.md) – k3d pe calculator și pas cu pas pe o
  VM gratuită Oracle Cloud (ARM, 2 OCPU / 12 GB) cu k3s, Traefik, HTTPS Let's Encrypt și un LLM mic
  (`qwen2.5:1.5b`).

## Structura repo-ului

```
apps/
  api/        NestJS: REST, auth JWT, Mongoose, Swagger
  web/        React + Vite: UI, rute, shadcn/ui
  worker/     NestJS: cozi BullMQ (conectori, parsare, scor)
packages/
  shared/     scheme Zod, reguli (scor, recomandări), AI simulat
e2e/          teste Playwright și capturile pentru README
infra/
  docker/     docker-compose.yml (mongo, redis, ollama, mailpit, aplicația), nginx
  k8s/        Kustomize: base, overlay-uri local (k3d) și oracle (k3s)
docs/         specificație și abateri, etape, capturi de ecran
scripts/      setup.ps1, dev.ps1, reset-data.ps1
Dockerfile    imaginile api, worker, web
.github/      CI și publicarea imaginilor (GitHub Actions)
.data/        date locale, ignorate de git: mongo, redis, ollama, pnpm store
```

## Confidențialitate

Aplicația e pentru uz personal, cu un singur cont. Secretele stau doar în variabile de mediu
(`.env` și `secrets.env` nu sunt comise), CV-urile rămân pe discul tău sau al serverului tău, iar
alertele merg doar la adresa contului. Fișierele CV sunt criptate pe disc (AES-256-GCM, cheia în
`UPLOADS_KEY`). Din **Setări → Datele tale** îți exporți toate datele (JSON) sau îți ștergi contul cu
tot ce ține de el: CV-uri și fișierele lor, scoruri, tracker, căutări salvate, planuri.
