# Local cloud lab (₹0)

A complete DevOps pipeline for the AI Work Memory app, running entirely inside a GitHub Codespace: no cloud account, no cost.

```mermaid
flowchart LR
  you["You: git push"] --> gh["GitHub repo"]
  gh -->|"GitHub Actions"| ghcr["GHCR: backend image"]

  subgraph cs["Codespace"]
    ansible["Ansible"] -->|"installs"| tools["terraform · kubectl · kind · helm · argocd"]
    tf["Terraform"] --> floci[("Floci (fake AWS): S3 · ECR · SSM")]

    subgraph k8s["kind cluster: awm-lab"]
      argo["ArgoCD"] -->|"renders the Helm chart"| fe
      subgraph ns["namespace: awm"]
        fe["frontend :30080"] --> be["backend :8000"] --> pg[("postgres + disk")]
      end
    end
  end

  gh -->|"watched every 3 min"| argo
  browser["Browser"] -->|"Ports tab: 30080"| fe
```

| Layer | Tool | Folder |
|---|---|---|
| Workstation setup | Ansible | `infra/ansible/` |
| Cloud resources | Terraform + Floci | `infra/terraform/`, `infra/floci/` |
| Kubernetes | kind | `infra/kind/` |
| App packaging | Helm | `infra/helm/awm/` |
| GitOps | ArgoCD | `infra/argocd/` |
| Image build | GitHub Actions → GHCR | `.github/workflows/` |

## Start everything

```bash
./scripts/lab-up.sh
```

## Look around

| What | How |
|---|---|
| The app | Ports tab → 🌐 on **30080** |
| Pods | `k9s` → `:pods` → `0` |
| ArgoCD | `kubectl port-forward --address 0.0.0.0 svc/argocd-server -n argocd 8080:80` → Ports → 🌐 **8080** (user `admin`) |
| ArgoCD password | `kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath="{.data.password}" \| base64 -d` |
| Fake AWS | `curl -s localhost:4566/ \| grep -o "<Name>[^<]*</Name>"` and `terraform output` |

## Deploy a change (GitOps)

Edit `infra/helm/awm/values.yaml` → commit → push. ArgoCD applies it within ~3 minutes. Manual `kubectl` changes are undone automatically (self-heal).

## Secrets

Never in Git. `infra/helm/secrets.local.yaml` is gitignored; `lab-up.sh` creates the `awm-secrets` Secret from it.