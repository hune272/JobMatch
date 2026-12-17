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

- Rutele API sunt încă fără prefixul `/api/v1` (`/auth/*`, `/me`, `/health`); prefixul se adaugă
  când apar primele module de domeniu.
- `POST /auth/register` nu există (un singur cont, creat din `ADMIN_EMAIL` / `ADMIN_PASSWORD`).
  `POST /auth/logout` nu e necesar încă: tokenurile sunt stateless, logout-ul șterge tokenurile din
  browser.
- Guard-ul JWT este scris direct cu `@nestjs/jwt` (fără Passport).
