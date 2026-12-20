# Specificația JobMatch

Documentul complet (surse, funcționalități, arhitectură, model de date, API, scor, plan, faza 2,
riscuri): https://claude.ai/artifact/589J9oSc87D3Eae7QFNhND

Rezumatul este în [README](../README.md). Deciziile tehnice sunt în [decisions/](decisions/).

## Decizii luate pe 16 decembrie 2026

- Utilizatori: aplicația e pentru o singură persoană, cu un singur cont și fără înregistrare publică.
- Modele AI: gratuite, rulate local prin Ollama.
- Ținta: Cluj și remote, internship și junior. Un „mod extins” aduce mai multe variante.
- Kubernetes: local cu k3d; demo public pe k3s pe Oracle Always Free (fără cluster gestionat cu plată).
- Repo: public pe GitHub.

## Abateri față de specificație în M0

- Rutele API au fost fără prefixul `/api/v1` în M0; din M1 toate rutele sunt sub `/api/v1`
  (inclusiv `/api/v1/health`). Swagger rămâne la `/api/docs`.
- `POST /auth/register` nu există (un singur cont, creat din `ADMIN_EMAIL` / `ADMIN_PASSWORD`).
  `POST /auth/logout` nu e necesar încă: tokenurile sunt stateless, logout-ul șterge tokenurile din
  browser.
- Guard-ul JWT este scris direct cu `@nestjs/jwt` (fără Passport).

## Abateri față de specificație în M1

- Textul CV-ului se extrage în API la upload (nu în worker), ca un fișier fără text (scanat) să fie
  refuzat imediat; worker-ul face doar partea cu LLM-ul.
- Fișierele CV stau local în `.data/uploads` (`UPLOADS_DIR`), necriptate; stocarea S3 / MinIO
  criptată vine odată cu deploy-ul (M5).
- Taxonomia de skilluri e în cod (`packages/shared/src/skills/taxonomy.ts`, ~160 de skilluri) și se
  sincronizează în colecția `skills` la pornirea API-ului; ESCO nu e folosit încă.
- Un skill extras de LLM fără dovadă în textul CV-ului (nici citatul, nici numele) este eliminat.
- Preferințele au în plus `extendedMode` („mod extins”) și se editează în Onboarding și în Setări.
- `GET /skills` (lista taxonomiei) e un endpoint în plus.
- Validarea body-urilor se face cu schemele Zod din `packages/shared` (aceleași în API, worker și
  web), nu cu class-validator; formularele din web folosesc state React simplu, fără React Hook Form.
- Starea parsării se urmărește prin polling la `GET /resumes/:id/status` (la 2 s), nu prin SSE.
- `GET /resumes` (lista versiunilor) e un endpoint în plus.
- Ollama rulează cu `OLLAMA_MAX_LOADED_MODELS=1`: în VM-ul Docker (~8 GB) LLM-ul și modelul de
  embeddings nu încap împreună.

## Încă lipsesc (planificate)

- Loguri Pino (acum loggerul implicit Nest) – M5, odată cu deploy-ul.
- `DELETE /me` (ștergerea contului și a datelor, GDPR) și export date – M5.
- Embeddings pe colecția `skills` și indexurile Atlas Vector Search – M3.
- Build de imagini Docker în CI și teste e2e Playwright – M5.
