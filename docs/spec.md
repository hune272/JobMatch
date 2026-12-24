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

## Abateri față de specificație în M2

- robots.txt se respectă implicit peste tot (`STRICT_ROBOTS=true`). Remotive și SmartRecruiters
  interzic `/api/` în robots.txt pentru crawlere, deși documentația lor invită dezvoltatorii să
  folosească API-ul, așa că sunt **oprite implicit** (în Setări apar cu motivul). Cu
  `STRICT_ROBOTS=false` le poți porni: atunci pentru API-urile publice documentate se aplică
  termenii API-ului, iar paginile web (pagina de cariere, importul unui link) respectă în continuare
  robots.txt.
- Remotive: cel mult o cerere la 6 ore (termenii lor: max. 4 pe zi), link înapoi și „via Remotive”
  pe fiecare job.
- Cerințele cu LLM se extrag doar pentru joburile relevante (rol tehnic, nu senior / lead, Cluj,
  România sau remote; orice loc în „modul extins”). Celelalte au doar skillurile găsite cu taxonomia.
  Motivul: ~2–3 minute per job pe CPU.
- Joburile de la agregatoare fără niciun skill tehnic cunoscut nu se salvează (Arbeitnow are multe
  joburi din alte domenii).
- Deduplicarea după embeddings cere și același oraș (o firmă publică adesea același rol în mai
  multe orașe).
- Joburile de la agregatoare se marchează expirate după 14 zile în care nu mai apar; cele din ATS,
  când dispar de pe board.
- `GET /jobs` nu are încă `minScore` și sortarea după scor (vin cu scorul, în M3);
  `POST /jobs/search/semantic` vine tot în M3.
- `POST /jobs/import` răspunde 202, iar starea importului se vede în `GET /jobs/:id`
  (`importStatus`).

## Abateri față de specificație în M3

- Similaritatea dintre skilluri (creditul parțial) se calculează în memorie din embeddings-urile
  salvate pe `skills`, nu cu Vector Search: sunt ~200 de nume și un singur utilizator. Indexul
  Atlas Vector Search există pe `jobs.embedding` (căutarea semantică); embedding-ul profilului e
  vectorul de căutare, nu are index propriu.
- Partea de cerințe obligatorii e temperată când jobul are puține cerințe cunoscute
  (`(potrivite + k · 0,3) / (cerințe + k)`, k = 1 cu cerințe de la LLM, 2 cu cuvinte cheie). Fără
  listă nice-to-have, partea ei folosește similaritatea semantică.
- Limitarea la 60 se aplică pentru o limbă cerută lipsă sau când ai cu peste o jumătate de an mai
  puțin decât minimul cerut (anii se calculează din perioadele de experiență din CV).
- Explicația se generează la prima deschidere a jobului (`GET /matches/:jobId` o cere și răspunde
  cu `explanationStatus: pending`), nu pentru toate joburile; dacă modelul greșește de două ori se
  folosește un text fix construit din date.
- `GET /matches/:jobId` răspunde 404 cât timp scorul nu e calculat (și îl pune în coadă).

## Abateri față de specificație în M4

- Resursele de învățat sunt doar linkuri spre documentația oficială, dintr-o listă scrisă de mână
  (`SKILL_DOCS`, ~90 de skilluri); modelul local nu are voie să scrie linkuri, ca să nu inventeze
  adrese. Pentru skillurile fără intrare nu apare niciun link.
- „Deblochează” numără joburile unde skillul e singura cerință obligatorie lipsă.
- Sugestiile de adaptare a CV-ului: ce skilluri și ce experiență / proiecte să pui în față se
  calculează din profil (fără LLM); modelul scrie doar 2–4 sfaturi, verificate (nu are voie să-ți
  spună să treci în CV un skill pe care nu îl ai). Nu se folosește încă vector store-ul pe bucăți
  din profil: profilul e mic și încape întreg în prompt.
- Un skill marcat „am învățat” intră în profil doar când apeși „Adaugă în profil” și confirmi.
- Alertele căutărilor salvate: se salvează frecvența și se arată câte joburi noi a găsit fiecare
  căutare; trimiterea pe e-mail vine în M5.
- Planurile și sugestiile rulează pe aceeași coadă LLM ca explicațiile (concurență 1), înaintea
  extragerii de cerințe.

## Abateri față de specificație în M5

- Alertele pleacă dintr-o verificare orară (BullMQ job scheduler) a căutărilor „zilnic” /
  „săptămânal” scadente, nu dintr-un job repetabil separat pentru fiecare căutare: o singură
  programare, iar o căutare nouă sau o frecvență schimbată intră automat la următoarea verificare.
  „Joburi noi” = apărute (`firstSeenAt`) după ultima alertă.
- Linkul de dezabonare oprește alerta (frecvența devine „niciodată”) și e semnat cu HMAC, fără
  login și fără expirare; căutarea salvată rămâne.
- Testele e2e rulează cu `AI_PROVIDER=mock`, nu cu Ollama: în CI nu există GPU și un model de 7B
  pe CPU ar face un test să dureze zeci de minute. Calitatea răspunsurilor modelului e acoperită de
  verificările din worker (dovezi, grounding) și de testele lor unitare.
- Pe Oracle Always Free LLM-ul e `qwen2.5:1.5b` în loc de 7–8B (RAM și CPU), cu aceleași
  verificări; embeddings-urile rămân `bge-m3`.
- Imaginile se publică doar la un tag `v*`; deploy-ul pe server îl face omul, după ghidul din
  `infra/k8s/README.md` (fără deploy automat din CI).

## Abateri față de specificație la completarea fazei 1

- Ștergerea contului cere parola (în body) și scrierea cuvântului „ȘTERGE” în interfață. Răspunsul
  la o parolă greșită e 403, nu 401, ca să nu declanșeze reîmprospătarea tokenului și delogarea.
- Joburile colectate rămân după ștergerea contului: sunt anunțuri publice, nu date personale. Se
  șterge doar legătura cu contul (`importedBy`, `followedBy`).
- Exportul e un singur JSON, fără fișierele CV originale. Textul extras din ele e inclus.
- Cheia de criptare a CV-urilor, dacă `UPLOADS_KEY` lipsește, e derivată din
  `JWT_ACCESS_SECRET`, ca instalările existente să meargă fără pași noi.
- Salariul minim și tehnologiile de evitat nu elimină joburi din listă. Ele plafonează scorul la 60
  (blocker explicat), ca să vezi totuși jobul.
- Comparația de salariu se face doar pentru salarii în RON pe lună. Alte monede nu se convertesc.

## Încă lipsesc (planificate)

- Metrici (Prometheus); acum avem loguri Pino, `/health` și `sourceRuns`.
- Backup automat al bazei de date în cluster (acum: `mongodump` manual, vezi ghidul).
- Adzuna și ESCO (opționale în spec).
