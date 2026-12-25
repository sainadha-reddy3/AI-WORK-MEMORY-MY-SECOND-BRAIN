#!/usr/bin/env bash
# Start the whole local cloud lab. Safe to run again any time.
#   ./scripts/lab-up.sh

set -euo pipefail
cd "$(dirname "$0")/.."

echo "→ 1/5 Fake AWS (Floci + Terraform)"
(cd infra/floci && docker compose up -d)
sleep 3
(cd infra/terraform && terraform init -input=false >/dev/null && terraform apply -auto-approve -input=false >/dev/null)

echo "→ 2/5 Kubernetes cluster"
kind get clusters | grep -qx awm-lab || kind create cluster --config infra/kind/cluster.yaml

echo "→ 3/5 Lab images into the cluster"
for img in awm-backend-lab:0.1.0 awm-frontend-lab:0.1.0; do
  docker image inspect "$img" >/dev/null 2>&1 || { echo "   ⚠️  $img missing — rebuild it (see Task 19.4)"; exit 1; }
done
kind load docker-image awm-backend-lab:0.1.0 awm-frontend-lab:0.1.0 --name awm-lab >/dev/null

echo "→ 4/5 ArgoCD"
kubectl create namespace argocd --dry-run=client -o yaml | kubectl apply -f - >/dev/null
kubectl apply -n argocd --server-side --force-conflicts \
  -f https://raw.githubusercontent.com/argoproj/argo-cd/v2.13.0/manifests/install.yaml >/dev/null
kubectl patch configmap argocd-cmd-params-cm -n argocd --type merge -p '{"data":{"server.insecure":"true"}}' >/dev/null
kubectl rollout status deployment argocd-server -n argocd --timeout=300s >/dev/null

echo "→ 5/5 Secret + app"
[ -f infra/helm/secrets.local.yaml ] || { echo "   ⚠️  infra/helm/secrets.local.yaml missing"; exit 1; }
kubectl create namespace awm --dry-run=client -o yaml | kubectl apply -f - >/dev/null
if ! kubectl get secret awm-secrets -n awm >/dev/null 2>&1; then
  val() { grep "$1" infra/helm/secrets.local.yaml | cut -d'"' -f2; }
  kubectl create secret generic awm-secrets -n awm \
    --from-literal=postgres-password="$(val postgresPassword)" \
    --from-literal=auth-password-hash="$(val authPasswordHash)" \
    --from-literal=session-secret="$(val sessionSecret)" >/dev/null
fi
kubectl apply -f infra/argocd/awm-app.yaml >/dev/null

echo
echo "✅ Lab is up. ArgoCD is deploying the app (1–2 min)."
echo "   App:    Ports tab → 30080"
echo "   Pods:   k9s"
echo "   ArgoCD: kubectl port-forward --address 0.0.0.0 svc/argocd-server -n argocd 8080:80"