# Audit faza 1 (decembrie 2026)

Am verificat codul punct cu punct față de
[specificație](https://claude.ai/artifact/589J9oSc87D3Eae7QFNhND) pentru faza 1, apoi am rulat
aplicația cap-coadă, cu Ollama real și joburi reale. Fiecare punct are una din trei stări:

- **gata**: exista deja și merge;
- **reparat acum**: lipsea sau era incomplet, iar branch-ul `feat/phase1-complete` îl completează;
- **amânat**: lăsat intenționat pe mai târziu, cu motivul scris lângă.

Abaterile alese deliberat sunt detaliate în [spec.md](spec.md).

## Module

| Punct din spec                                                                                        | Stare            | Unde / note                                                                                                                                                      |
| ----------------------------------------------------------------------------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Upload PDF/DOCX, extragere text                                                                       | gata             | `apps/api/src/resumes` (pdf-parse, mammoth)                                                                                                                      |
| LLM cu output structurat (skilluri cu nivel și dovadă, experiență, proiecte, educație, limbi, roluri) | gata             | `apps/worker/src/resume`, schemă zod → JSON schema pentru Ollama; skillurile fără dovadă din CV se elimină                                                       |
| Normalizare skilluri la o taxonomie                                                                   | gata             | `packages/shared/src/skills` (160 de skilluri cu aliasuri)                                                                                                       |
| Ecran de confirmare a profilului                                                                      | gata             | `/profil`; profilul confirmat e sursa de adevăr                                                                                                                  |
| Preferințe: orașe, mod de lucru, nivel, salariu minim, limbi, tehnologii de evitat                    | **reparat acum** | Câmpurile existau, dar scorul nu folosea **salariul minim** și **tehnologiile de evitat**. Acum fiecare e un blocker care plafonează scorul la 60, cu explicație |
| Colectare programată la 6 h + import manual (link sau text)                                           | gata             | `IngestScheduler`, `POST /jobs/import`                                                                                                                           |
| Pornirea manuală a tuturor surselor                                                                   | **reparat acum** | `POST /sources/all/run` și butonul „Adună joburile acum” din onboarding                                                                                          |
| Normalizare + extragere cerințe (must, nice, ani, nivel, limbă)                                       | gata             | `apps/worker/src/jobs/enrich.processor.ts`                                                                                                                       |
| Deduplicare (fingerprint + embeddings)                                                                | gata             |                                                                                                                                                                  |
| Joburile expirate se marchează, nu se șterg                                                           | gata             |                                                                                                                                                                  |
| Filtre: oraș, mod, nivel, tehnologii, dată, sursă, companie, scor minim                               | gata             | `GET /jobs`                                                                                                                                                      |
| Filtru „salariu dacă există”                                                                          | **reparat acum** | `minSalary` în `GET /jobs` și în filtrele din pagină; păstrează doar joburile care afișează un salariu cel puțin egal                                            |
| Căutare text + semantică (Atlas Vector Search)                                                        | gata             | `POST /jobs/search/semantic`                                                                                                                                     |
| Sortare scor / dată / companie; mod extins                                                            | gata             |                                                                                                                                                                  |
| Căutări salvate cu alertă pe e-mail                                                                   | gata             | Verificat real: Mailpit a primit „26 joburi noi pentru «TypeScript Cluj»”                                                                                        |
| Scor 0–100 cu defalcare                                                                               | gata             | `packages/shared/src/match.ts`                                                                                                                                   |
| Explicație LLM bazată doar pe date                                                                    | gata             | Răspunsurile care pomenesc lucruri inexistente sunt respinse și se folosește un text generat din date (văzut în rularea reală)                                   |
| Aplică acum / Aproape / Companii de urmărit                                                           | gata             | `/recomandari`                                                                                                                                                   |
| Raport skill gap + resurse + idee de proiect; „învăț / am învățat”                                    | gata             | `/skill-gap`                                                                                                                                                     |
| Tracker cu stări, note, date                                                                          | gata             | `/tracker` (kanban, și pe ecrane mici)                                                                                                                           |
| Adaptarea CV-ului pe job, fără experiență inventată                                                   | gata             | Verificat real: skilluri puse în față, proiectul potrivit, sfaturi; `doNotClaim` gol                                                                             |

## Colecții (9 din 9)

`users`, `resumes`, `skills`, `jobs`, `companies`, `matches`, `applications`, `savedSearches`,
`sourceRuns`: **gata**, cu indexurile din spec.

În plus față de spec există `learning` (stările „învăț / am învățat” și planurile generate). Pe
lângă `breakdown`, `matches` are câmpuri explicite (`weights`, `blockers`, `capped`).

## Endpointuri (`/api/v1`)

| Grup                                                                      | Stare                                                                                                         |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| auth: login, refresh                                                      | gata                                                                                                          |
| auth: register, logout                                                    | **amânat** (decizie): un singur cont, fără înregistrare; logout-ul șterge tokenurile în browser, vezi spec.md |
| `GET /me`, `PATCH /me/preferences`                                        | gata                                                                                                          |
| `DELETE /me`                                                              | **reparat acum**, cu parola în body                                                                           |
| `GET /me/export`                                                          | **reparat acum** (export JSON)                                                                                |
| resumes (5), jobs (4), matches (2), recommendations (2), skill-gaps (2+1) | gata                                                                                                          |
| applications (4 + ștergere)                                               | gata                                                                                                          |
| companies (3)                                                             | gata                                                                                                          |
| saved-searches (GET/POST/DELETE + PATCH, seen, unsubscribe)               | gata                                                                                                          |
| sources (3)                                                               | gata; în plus, `all` ca nume pornește toate sursele                                                           |
| Stare prin polling sau SSE                                                | gata (polling; SSE nu e necesar pentru un singur utilizator)                                                  |

## Ecrane (8 din 8)

| Ecran       | Stare            | Note                                                                                                                                                                                                                                      |
| ----------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Onboarding  | **reparat acum** | S-a adăugat pasul 3, „Primele joburi”: urmărești companii, pornești colectarea, vezi câte joburi au scor, cu linkuri spre listă și recomandări. După un refresh pagina continuă cu ultimul CV și arată timpul real de analiză (CPU / GPU) |
| Profil      | gata             |                                                                                                                                                                                                                                           |
| Joburi      | gata             | + filtrul de salariu                                                                                                                                                                                                                      |
| Detaliu job | gata             |                                                                                                                                                                                                                                           |
| Recomandări | gata             |                                                                                                                                                                                                                                           |
| Skill gap   | gata             |                                                                                                                                                                                                                                           |
| Tracker     | gata             |                                                                                                                                                                                                                                           |
| Setări      | **reparat acum** | Surse active, companii urmărite și frecvența alertelor existau. S-a adăugat cardul „Datele tale”: export și ștergere cont (parolă + „ȘTERGE”). Motivul pentru care o sursă e oprită apare acum o singură dată                             |

Toate etichetele sunt în română; fiecare ecran are stări de încărcare, gol și eroare.

## Riscuri din spec

| Risc                                  | Stare            | Note                                                                                                                                                                                                                                                |
| ------------------------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fișiere CV criptate la rest           | **reparat acum** | AES-256-GCM (`apps/api/src/resumes/file-crypto.ts`); cheia vine din `UPLOADS_KEY`, generată de `setup.ps1`, sau e derivată din `JWT_ACCESS_SECRET`. Fișierele vechi, necriptate, se citesc în continuare                                            |
| Ștergere completă a contului          | **reparat acum** | Se șterg utilizatorul, toate CV-urile și fișierele lor, scorurile, trackerul, căutările salvate și planurile. Contul e scos din `followedBy` și `importedBy`. Joburile publice rămân. Verificat real: 0 documente rămase, folderul de fișiere șters |
| Set de 20 de joburi etichetate manual | **reparat acum** | `packages/shared/test/labelled-jobs.test.ts` (rezultatele mai jos)                                                                                                                                                                                  |
| Output JSON validat cu schema         | gata             |                                                                                                                                                                                                                                                     |
| Secrete doar în variabile de mediu    | gata             |                                                                                                                                                                                                                                                     |
| Pino logs, `/health`, `sourceRuns`    | **reparat acum** | `nestjs-pino` în api și worker: JSON în producție, linii lizibile în dezvoltare; antetele cu tokenuri sunt ascunse                                                                                                                                  |

Rezultatele setului de 20 de joburi etichetate:

- „bune”: 70–89;
- „ok”: 46–66;
- „slabe”: 7–19.

Fiecare job „bun” are scor peste oricare job „slab”, iar ordinea pe perechi corespunde etichetelor
în cel puțin 85% din cazuri.

## Pornire

| Ce                                     | Stare            | Note                                                                                                                                                                                                                              |
| -------------------------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts\dev.ps1` cu o singură comandă | **reparat acum** | Verifică `.env`, dependențele și Docker (mesaj clar dacă nu rulează). Folosește GPU-ul NVIDIA doar cu un driver suportat (550+); altfel explică de ce merge pe CPU. Descarcă modelele lipsă, setează Mailpit și afișează adresele |
| `pnpm stack:up` / `stack:down`         | **reparat acum** | `scripts/stack.mjs`: aceleași verificări, Ollama și modelele lui doar când nu e AI simulat, mesaje în română                                                                                                                      |
| Ollama fără memorie la încărcare       | **reparat acum** | Erorile trecătoare (model neîncărcat, conexiune refuzată) se reîncearcă de două ori, după 15 s și 45 s. Așa a apărut în rularea reală: primul CV a eșuat cu „Cannot allocate memory”                                              |

## Rulare reală (24 decembrie 2026)

Configurație: Windows 11, Docker Desktop, Ollama 0.40 pe CPU (driverul NVIDIA 546 e prea vechi
pentru GPU), `qwen2.5:7b` + `bge-m3`, bază de date de test separată, CV-ul de test din repo.

| Pas                                                                                                                       | Rezultat                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Pornire `dev.ps1`                                                                                                         | ~1 min până la API și worker gata                                                           |
| Analiza CV-ului (LLM + embedding)                                                                                         | **4 min 21 s**, 19 skilluri                                                                 |
| Companii urmărite (7): GitLab, Remote.com, UiPath găsite; Endava, Bitdefender, Accesa, Fortech nu au ATS public accesibil | detecție în câteva secunde                                                                  |
| Colectare (Greenhouse, Ashby, Arbeitnow)                                                                                  | **514 joburi** în ~4 s                                                                      |
| Embeddings pentru 438 de joburi + scor pentru 502                                                                         | **~7 min** (≈15 s / lot de 16)                                                              |
| Recomandări, skill gap, export                                                                                            | < 0,3 s fiecare                                                                             |
| Explicație (LLM)                                                                                                          | 85 s; răspunsul a fost respins de verificare și s-a folosit textul generat din date         |
| Plan de învățare (Java) și adaptare CV                                                                                    | ~1–2 min fiecare; corecte, cu mici stângăcii de limbă ale modelului de 7B                   |
| Alertă e-mail                                                                                                             | primită în Mailpit                                                                          |
| Ștergere cont din UI                                                                                                      | parola greșită e refuzată fără delogare; cu parola corectă totul e șters și ajungi la login |

**Concluzie:** pe CPU totul merge, dar încet la prima rulare (≈12 minute de la CV la joburi cu
scor). Interfața arată progresul, iar nimic nu expiră: limita pentru apelurile la Ollama e de 20 de
minute. Cu driverul NVIDIA actualizat (550+), `dev.ps1` pornește singur Ollama pe GPU
(`infra/docker/docker-compose.gpu.yml`).

## Amânat

- **Adzuna**: opțională în spec și cere cheie API; Jooble e deja suportat cu cheie.
- **ESCO**: opțional în spec; taxonomia locală acoperă skillurile din joburile țintă.
- **Register / logout pe server**: decizia „un singur cont”, vezi spec.md.
- **Metrici (Prometheus)**: spec-ul cere doar loguri, `/health` și `sourceRuns`.
- **Companiile din Cluj fără ATS public** (Endava pe SmartRecruiters e blocată de robots.txt,
  Bitdefender, Accesa, Fortech): rămân importul manual și `STRICT_ROBOTS=false` pe răspunderea
  ta. Mesajul din aplicație spune asta.
