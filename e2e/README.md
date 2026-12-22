# End-to-end tests (Playwright)

One test walks the main flow of the spec in a real browser, against the whole stack built from the
Dockerfile: log in → upload `apps/api/test/fixtures/sample-cv.pdf` → confirm the profile → import
two jobs → jobs list with scores → recommendations → save a job → tracker.

The stack runs with `AI_PROVIDER=mock` (deterministic answers and embeddings, no Ollama), so a run
takes seconds and needs no GPU or model download. The LLM itself is covered by the unit tests of
the parser, the extractor and the grounding checks, and by the manual checks described in the
README.

## Run locally

```powershell
$env:JOBMATCH_ENV_FILE = "$PWD/e2e/ci.env"; pnpm stack:up
pnpm --filter @jobmatch/e2e exec playwright install chromium   # once (or: $env:E2E_CHANNEL="msedge")
pnpm e2e
pnpm stack:down
```

The test needs an empty database (`MONGODB_DB=jobmatch_e2e` in `ci.env`; it is separate from your
own `jobmatch` data). To run it again, drop it first:

```powershell
docker exec jobmatch-mongo-1 mongosh --quiet --eval 'db.getSiblingDB("jobmatch_e2e").dropDatabase()'
docker compose -f infra/docker/docker-compose.yml --profile app restart api worker
```

Variables: `E2E_BASE_URL` (default `http://localhost:8080`), `E2E_EMAIL`, `E2E_PASSWORD` (default:
the ones in `ci.env`), `E2E_CHANNEL` (`msedge` or `chrome` to use an installed browser).

In CI the same steps run in the `e2e` job of `.github/workflows/ci.yml`; on failure the HTML
report and traces are uploaded as an artifact.
