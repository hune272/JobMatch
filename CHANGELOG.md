# Changelog

Etapele proiectului (milestone-uri), de la cea mai nouă. Fiecare etapă e un branch și un PR
(`feat/m<n>-…`), cu commituri `M<n> – <etapă>: …`. Abaterile de la specificație sunt în
[docs/spec.md](docs/spec.md).

## M5 – Publicare _(în lucru)_

- **Imagini Docker** dintr-un singur `Dockerfile` cu trei ținte: `api`, `worker` (Node 24 Alpine,
  utilizator `node`, doar dependențele de producție prin `pnpm deploy`) și `web` (nginx neprivilegiat
  pe portul 8080: fișierele SPA, fallback pe `index.html`, `/api` trimis la API). Codul se compilează
  o singură dată pe arhitectura mașinii; doar dependențele native se instalează pe arhitectura țintă
  → imagini **amd64 + arm64**.
- **Docker Compose**: profilul `app` pornește toată aplicația din imagini
  (`pnpm stack:up` → <http://localhost:8080>), plus **Mailpit** pentru e-mailuri locale.
- **Alerte pe e-mail** pentru căutările salvate: un job BullMQ verifică din oră în oră căutările
  „zilnic / săptămânal” scadente și trimite joburile apărute de la ultima alertă (nodemailer, SMTP
  din variabile de mediu; fără `SMTP_HOST` doar se scriu în log). Linkul „Oprește alerta” e semnat
  (HMAC) și merge fără login.
- **`AI_PROVIDER=mock`**: răspunsuri deterministe și embeddings „bag of words” în locul lui Ollama,
  pentru testele e2e și un demo rapid.
- Worker-ul răspunde la `GET /health` (MongoDB + Redis) pentru probe Docker și Kubernetes.
- **Teste e2e Playwright** (`pnpm e2e`): login → CV → confirmare profil → joburi cu scor →
  recomandări → tracker, pe stiva din Docker, cu AI simulat; rulează și în CI.
- **CI**: jobul `e2e` (stiva din Docker + Playwright) și jobul `k8s` (manifeste validate cu
  kubeconform); workflow-ul `Images` construiește imaginile amd64 + arm64 la fiecare PR și le
  publică pe `ghcr.io/hune272/jobmatch-*` doar la un tag `v*`.
- **Kubernetes** (`infra/k8s`, Kustomize): Mongo Atlas Local (StatefulSet + disc), Redis, api /
  worker / web cu probe și limite, Ingress Traefik, ConfigMap și secrete din `secrets.env` (ignorat
  de git); Ollama opțional; overlay-uri `local` (k3d) și `oracle` (k3s pe VM ARM Always Free, model
  mic). Ghid pas cu pas în [infra/k8s/README.md](infra/k8s/README.md).
- **Tracker pe ecrane mici**: coloanele se așază una sub alta pe telefon și se derulează lateral
  pe laptop; meniul devine bară sus sub 768 px.
- README cu capturi de ecran (`docs/screenshots`, generate cu `pnpm --filter @jobmatch/e2e
screenshots`) și acest changelog.

## M4 – Recomandări _(în PR)_

- **Recomandări** (`GET /recommendations`): „Aplică acum” (scor ≥ 60, recent, nicio cerință
  obligatorie lipsă), „Aproape” (1–2 cerințe lipsă, cu ce să înveți), „Companii de urmărit”; praguri
  în `RECOMMENDATION_RULES`.
- **Skill gap**: skillurile lipsă ponderate cu scorul joburilor și câte joburi deblochează; **plan de
  învățare** cu link spre documentația oficială (listă verificată), pași și o idee de proiect,
  scrise de LLM și verificate („grounding”).
- **Tracker** kanban (salvat → aplicat → interviu → ofertă / respins) cu istoric, date și note;
  **sugestii CV** per job.
- **Căutări salvate** cu numărul de joburi noi și frecvența alertei.

## M3 – Scor de potrivire _(în PR)_

- Scor 0–100: 45% cerințe obligatorii, 15% nice-to-have, 20% similaritate semantică (`bge-m3`),
  10% nivel, 5% locație, 5% limbi; plafon 60 pentru o limbă lipsă sau prea puțini ani.
- Credit parțial pentru skilluri apropiate, recalculare automată în coada `match`.
- Explicație scrisă de LLM, verificată (fără tehnologii inventate, fără contradicții, aceeași
  limbă), altfel text fix.
- Căutare semantică cu Atlas Vector Search, filtru de scor minim și sortare după scor.

## M2 – Colectare joburi _(în PR)_

- Conectori pentru Greenhouse, Lever, Ashby, SmartRecruiters, Recruitee, Arbeitnow, Remotive și
  Jooble, printr-un client HTTP comun (robots.txt, pauză între cereri, cache 6h).
- Companii urmărite cu ATS detectat automat; import manual (link sau text lipit).
- Normalizare, deduplicare (amprentă + embeddings), joburi expirate marcate, cerințe extrase cu LLM
  doar pentru joburile relevante; rulare la 6 ore.
- Ecranele Joburi (filtre în URL) și Detaliu job.

## M1 – CV și profil _(în PR)_

- Upload PDF / DOCX (max 5 MB, tip verificat după conținut), versiuni, parsare în worker cu
  `qwen2.5:7b` și output JSON validat; skillurile fără dovadă în CV sunt eliminate.
- Taxonomie de ~160 de skilluri cu aliasuri și normalizator.
- Profil editabil și confirmat, preferințe (implicit Cluj-Napoca + remote, internship + junior).

## M0 – Fundație

- Monorepo pnpm (api NestJS, worker NestJS + BullMQ, web React + Vite, shared Zod), Docker Compose
  (MongoDB Atlas Local, Redis, Ollama), CI cu lint, build și teste.
- Auth JWT (access + refresh), un singur cont creat din `.env`, schelet UI cu cele 8 ecrane.
