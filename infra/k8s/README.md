# JobMatch pe Kubernetes

Manifeste Kustomize pentru k3s (server) și k3d (local). Aceleași imagini ca în Docker Compose,
construite din `Dockerfile` (ținte `api`, `worker`, `web`, pentru amd64 și arm64).

```
infra/k8s/
├── base/                 namespace, ConfigMap, Mongo (StatefulSet + disc), Redis,
│                         api / worker / web (Deployment + probe /health + limite), Ingress Traefik
├── components/
│   ├── ollama/           opțional: LLM local în cluster (disc pentru modele)
│   └── mailpit/          doar local: prinde toate e-mailurile de alertă
├── overlays/
│   ├── local/            k3d pe calculatorul tău, imagini „local”, AI_PROVIDER=mock
│   └── oracle/           k3s pe o VM Oracle Always Free (ARM), Ollama cu model mic, HTTPS
└── secrets.env.example   șablonul secretelor (fără valori reale)
```

Secretele nu sunt în git: fiecare overlay le citește din `overlays/<nume>/secrets.env`
(ignorat de git), copiat din `secrets.env.example`. Fără fișier, `kubectl apply -k` se oprește cu
eroare – intenționat, ca să nu pornească nimic cu parole goale.

Verificare fără cluster (rulează și în CI, jobul `k8s`):

```powershell
kubectl kustomize infra/k8s/overlays/oracle
```

---

## Local, cu k3d

Ai nevoie de Docker, [k3d](https://k3d.io) și kubectl.

```powershell
# 1. Cluster cu Traefik pe portul 8080 al calculatorului
k3d cluster create jobmatch -p "8080:80@loadbalancer"

# 2. Imaginile, construite local și copiate în cluster
foreach ($t in "api","worker","web") { docker build --target $t -t ghcr.io/hune272/jobmatch-${t}:local . }
k3d image import -c jobmatch ghcr.io/hune272/jobmatch-api:local ghcr.io/hune272/jobmatch-worker:local ghcr.io/hune272/jobmatch-web:local

# 3. Secretele (completează valorile)
Copy-Item infra/k8s/secrets.env.example infra/k8s/overlays/local/secrets.env

# 4. Pornește
kubectl apply -k infra/k8s/overlays/local
kubectl -n jobmatch get pods -w
```

Aplicația: <http://jobmatch.localhost:8080>. E-mailurile:
`kubectl -n jobmatch port-forward svc/mailpit 8025` → <http://localhost:8025>.

Local rulează cu `AI_PROVIDER=mock` (răspunsuri deterministe, fără model). Pentru LLM-ul real
decomentează `components/ollama` în `overlays/local/kustomization.yaml`, pune
`AI_PROVIDER: ollama` și descarcă modelele ca la pasul 7 de mai jos (ai nevoie de ~8 GB RAM liberi
pentru qwen2.5:7b).

Oprire: `k3d cluster delete jobmatch`.

---

## Server gratuit: Oracle Cloud Always Free + k3s

Ținta: o VM ARM (Ampere A1) cu **2 OCPU și 12 GB RAM**, în limita gratuită „Always Free”.
Pașii de mai jos îi faci tu: contul, VM-ul și DNS-ul sunt ale tale.

### Ce încape și ce nu

| Componentă                          | RAM (aprox.) | Notă                                       |
| ----------------------------------- | ------------ | ------------------------------------------ |
| Mongo Atlas Local (mongod + mongot) | 1–2,5 GB     | limită 2,5 GB în overlay                   |
| Ollama + qwen2.5:1.5b               | 2–3 GB       | limită 5 GB; un singur model încărcat      |
| Ollama + bge-m3 (embeddings)        | 1,2 GB       | alternează cu LLM-ul (MAX_LOADED_MODELS=1) |
| api + worker + web + redis          | ~1 GB        |                                            |
| k3s + sistem                        | ~1 GB        |                                            |

- **qwen2.5:7b nu încape** lângă restul și ar răspunde în minute pe 2 nuclee ARM. Overlay-ul
  folosește `qwen2.5:1.5b` (~10–40 s pe răspuns). `qwen2.5:3b` dă texte mai bune, dar e cam de
  două ori mai lent – schimbă `OLLAMA_LLM_MODEL` în `overlays/oracle/config.yaml` dacă vrei.
- Un model mic greșește mai des: verificările din worker (dovezi din CV, „grounding”) aruncă
  răspunsurile inventate și se întorc la șabloane, deci aplicația rămâne corectă, doar mai puțin
  bogată în text.
- **bge-m3 rămâne**: indexul Vector Search e construit pentru 1024 de dimensiuni. Un alt model de
  embeddings cere reindexarea tuturor joburilor.
- Analiza CV-ului și importul de joburi durează mai mult decât local (minute, nu secunde): coada
  `enrich` rulează un singur job odată.

### 1. Contul și VM-ul

1. Creează cont pe <https://www.oracle.com/cloud/free/> (cere card pentru verificare; resursele
   „Always Free” nu se taxează). Alege o regiune apropiată (ex. Frankfurt) – nu se mai poate
   schimba.
2. **Compute → Instances → Create instance**
   - Image: **Canonical Ubuntu 24.04** (aarch64)
   - Shape: **Ampere → VM.Standard.A1.Flex**, 2 OCPU, 12 GB
   - Networking: VCN nou cu subnet public, „Assign a public IPv4 address”
   - SSH: încarcă cheia ta publică (`ssh-keygen -t ed25519` dacă nu ai)
   - Boot volume: 50–100 GB (până la 200 GB total sunt gratuiți)

   Dacă primești „Out of capacity”, încearcă alt Availability Domain sau mai târziu.

3. **Rețea:** în VCN → Security List al subnetului, adaugă _Ingress Rules_ pentru TCP **80** și
   **443** de la `0.0.0.0/0`. (Portul 22 e deschis implicit. Nu deschide 6443 – administrezi
   clusterul prin SSH.)

### 2. Pregătește VM-ul

```bash
ssh ubuntu@<IP-public>
sudo apt update && sudo apt -y upgrade

# Imaginile Ubuntu de la Oracle blochează tot în iptables, în afară de SSH:
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo netfilter-persistent save
```

### 3. Instalează k3s

```bash
curl -sfL https://get.k3s.io | sh -
sudo kubectl get nodes          # Ready după ~30 s

# kubectl fără sudo
mkdir -p ~/.kube && sudo cp /etc/rancher/k3s/k3s.yaml ~/.kube/config && sudo chown $USER ~/.kube/config
```

k3s vine cu Traefik (Ingress) și cu `local-path` (discuri pe VM) – ambele folosite de manifeste.

### 4. HTTPS cu Let's Encrypt (Traefik)

Ai nevoie de un nume care duce la IP-ul VM-ului: domeniul tău (înregistrare A) sau, fără DNS,
`jobmatch.<IP-public>.sslip.io` (ex. `jobmatch.130.61.10.20.sslip.io`).

```bash
sudo tee /var/lib/rancher/k3s/server/manifests/traefik-config.yaml <<'EOF'
apiVersion: helm.cattle.io/v1
kind: HelmChartConfig
metadata:
  name: traefik
  namespace: kube-system
spec:
  valuesContent: |-
    persistence:
      enabled: true
    certificatesResolvers:
      letsencrypt:
        acme:
          email: ADRESA-TA@exemplu.ro
          storage: /data/acme.json
          httpChallenge:
            entryPoint: web
    ports:
      web:
        redirections:
          entryPoint:
            to: websecure
            scheme: https
EOF
```

(Adresa de e-mail e cea la care Let's Encrypt trimite avertismente de expirare.)

### 5. Imaginile

Imaginile se publică pe `ghcr.io/hune272/jobmatch-{api,worker,web}` de workflow-ul
`.github/workflows/images.yml`, doar când împingi un tag `v*`:

```powershell
git tag v0.5.0
git push origin v0.5.0
```

Workflow-ul construiește amd64 + arm64 și pune tagurile `0.5.0`, `0.5` și `latest`. După prima
publicare, verifică în GitHub → _Packages_ că fiecare pachet e **Public** (altfel clusterul are
nevoie de un `imagePullSecret`). Tagul din `overlays/oracle/kustomization.yaml` (`newTag: 0.5.0`)
trebuie să existe.

### 6. Configurează și pornește

Pe calculatorul tău (sau direct pe VM, după `git clone`):

1. În `overlays/oracle/config.yaml` și `overlays/oracle/ingress.yaml` înlocuiește `HOST` cu numele
   de la pasul 4.
2. `cp infra/k8s/secrets.env.example infra/k8s/overlays/oracle/secrets.env` și completează:
   secrete JWT noi (comanda din fișier), `ADMIN_EMAIL`, `ADMIN_PASSWORD` (o parolă lungă – aplicația
   e publică), opțional SMTP pentru alerte (fără `SMTP_HOST` alertele sunt doar scrise în log).
3. Pe VM:

```bash
git clone https://github.com/hune272/JobMatch.git && cd JobMatch
# copiază aici secrets.env și modificările de la pașii 1–2 (scp), apoi:
kubectl apply -k infra/k8s/overlays/oracle
kubectl -n jobmatch get pods -w     # mongo pornește în 1–2 minute
```

### 7. Modelele Ollama (o singură dată, rămân pe disc)

```bash
kubectl -n jobmatch exec deploy/ollama -- ollama pull qwen2.5:1.5b
kubectl -n jobmatch exec deploy/ollama -- ollama pull bge-m3
```

### 8. Verifică

```bash
kubectl -n jobmatch get pods                       # toate Running / Ready
curl -s https://HOST/api/v1/health                 # {"status":"ok",...}
kubectl -n jobmatch logs deploy/worker --tail 50   # surse de joburi, alerte
```

Apoi deschide `https://HOST`, intră cu contul din `secrets.env` și încarcă CV-ul.

### Actualizare, backup, oprire

- **Versiune nouă:** tag nou (`v0.5.1`), schimbă `newTag` în overlay, `kubectl apply -k ...`.
- **Backup Mongo:**
  `kubectl -n jobmatch exec mongo-0 -- mongodump --archive --gzip > jobmatch-$(date +%F).gz`
  (copiază arhiva în afara VM-ului).
- **Secrete schimbate:** editezi `secrets.env` și rulezi din nou `kubectl apply -k` – numele
  Secretului primește alt sufix, deci podurile repornesc singure.
- **Oprire completă:** `kubectl delete -k infra/k8s/overlays/oracle` (discurile Mongo rămân până
  ștergi PVC-urile: `kubectl -n jobmatch delete pvc --all`).
