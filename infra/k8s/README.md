# Kubernetes (planned)

Empty for now. Plan:

- **Local:** k3d cluster running the same images as docker-compose (api, worker, web, mongo, redis, ollama).
- **Production:** k3s on an Oracle Cloud VM.
- Manifests/Helm or Kustomize overlays (`local`, `prod`) will live here.
