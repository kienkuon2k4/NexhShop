#!/usr/bin/env bash
# Cài hoặc nâng cấp NextShop lên cluster lab (kubeadm, một máy worker) từ máy dev:
#   KUBECONFIG=<kubeconfig của lab> WORKER=ubuntu@192.168.29.21 deploy/k8s-lab/deploy.sh
# Các bước: build image (docker compose) -> nạp vào containerd của worker -> Secret -> hạ tầng -> helm (Job migration
# chạy trước) -> nạp dữ liệu demo (SEED=0 để bỏ qua). Chạy lại được: Secret đã có thì giữ nguyên.
# SKIP_IMAGES=1: dùng image đã nạp (cùng TAG), không build lại.
set -euo pipefail
: "${KUBECONFIG:?Đặt KUBECONFIG trỏ tới kubeconfig của cluster lab}"
: "${WORKER:?Đặt WORKER=<user>@<IP máy worker>, vd. ubuntu@192.168.29.21}"
export KUBECONFIG
SSH_OPTS=${SSH_OPTS:-}
IP=${WORKER#*@}
HOST=${HOST:-nextshop.$IP.sslip.io}
INGRESS_PORT=${INGRESS_PORT:-32080}
NS=nextshop
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
cd "$ROOT"
# Có thay đổi chưa commit thì thêm mốc thời gian, để pod chạy image mới thay vì giữ image cũ cùng tag.
TAG=${TAG:-$(git rev-parse --short HEAD)$(git diff --quiet HEAD && echo "" || date +-%Y%m%d%H%M%S)}
SERVICES=(identity core ordering search media payment notification chat gateway web)

echo "== Cluster: $(kubectl config current-context) ($(kubectl get nodes --no-headers | wc -l) node), bản $TAG"

if [ "${SKIP_IMAGES:-0}" != 1 ]; then
  echo "== Build image"
  docker compose --profile app build "${SERVICES[@]}"
  images=()
  for s in "${SERVICES[@]}"; do docker tag "nextshop-$s:latest" "nextshop-$s:$TAG"; images+=("nextshop-$s:$TAG"); done

  echo "== Nạp image vào containerd của $WORKER"
  # shellcheck disable=SC2086
  docker save "${images[@]}" | ssh $SSH_OPTS "$WORKER" sudo ctr -n k8s.io images import - | tail -1
fi

echo "== Secret"
kubectl create namespace "$NS" --dry-run=client -o yaml | kubectl apply -f - >/dev/null
rand() { openssl rand -hex "${1:-24}"; }
if ! kubectl -n "$NS" get secret nextshop-infra >/dev/null 2>&1; then
  PG=$(rand) MQ=$(rand) MEILI=$(rand) S3=$(rand)
  S3_JSON=$(printf '{"identities":[{"name":"nextshop-media","credentials":[{"accessKey":"nextshop","secretKey":"%s"}],"actions":["Admin","Read","Write","List","Tagging"]}]}' "$S3")
  kubectl -n "$NS" create secret generic nextshop-infra \
    --from-literal=POSTGRES_PASSWORD="$PG" --from-literal=RABBITMQ_PASSWORD="$MQ" \
    --from-literal=MEILI_MASTER_KEY="$MEILI" --from-literal=S3_SECRET_KEY="$S3" --from-literal=s3.json="$S3_JSON" >/dev/null
  db() { echo "postgres://nextshop:$PG@postgres:5432/$1"; }
  kubectl -n "$NS" create secret generic nextshop-secrets \
    --from-literal=INTERNAL_API_KEY="$(rand 32)" \
    --from-literal=JWT_PRIVATE_KEY="$(openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256)" \
    --from-literal=IDENTITY_DATABASE_URL="$(db nextshop_identity)" --from-literal=DATABASE_URL="$(db nextshop)" \
    --from-literal=ORDERING_DATABASE_URL="$(db nextshop_ordering)" --from-literal=PAYMENT_DATABASE_URL="$(db nextshop_payment)" \
    --from-literal=NOTIFICATION_DATABASE_URL="$(db nextshop_notification)" --from-literal=CHAT_DATABASE_URL="$(db nextshop_chat)" \
    --from-literal=REDIS_URL=redis://redis:6379 --from-literal=RABBITMQ_URL="amqp://nextshop:$MQ@rabbitmq:5672" \
    --from-literal=MEILI_URL=http://meilisearch:7700 --from-literal=MEILI_MASTER_KEY="$MEILI" \
    --from-literal=S3_ENDPOINT=http://seaweedfs:8333 --from-literal=S3_PUBLIC_ENDPOINT="http://$IP:32333" \
    --from-literal=S3_ACCESS_KEY=nextshop --from-literal=S3_SECRET_KEY="$S3" >/dev/null
  echo "   đã tạo nextshop-infra, nextshop-secrets"
else
  echo "   giữ Secret đang có"
fi

echo "== Hạ tầng"
kubectl apply -f deploy/k8s-lab/infra.yaml >/dev/null
for d in postgres redis rabbitmq meilisearch seaweedfs mailpit; do kubectl -n "$NS" rollout status "deploy/$d" --timeout=300s >/dev/null; done
# Ở production service không tự tạo database: tạo sẵn database của từng service.
for db in nextshop_identity nextshop_ordering nextshop_payment nextshop_notification nextshop_chat; do
  kubectl -n "$NS" exec deploy/postgres -- sh -c \
    "psql -U nextshop -d nextshop -tAc \"SELECT 1 FROM pg_database WHERE datname = '$db'\" | grep -q 1 || createdb -U nextshop $db"
done

echo "== Helm"
helm upgrade --install nextshop deploy/helm/nextshop -n "$NS" -f deploy/k8s-lab/values.yaml \
  --set image.tag="$TAG" --set ingress.host="$HOST" --set publicUrl="http://$HOST:$INGRESS_PORT" \
  --wait --timeout 10m >/dev/null
kubectl -n "$NS" get pods

if [ "${SEED:-1}" = 1 ]; then
  echo "== Dữ liệu demo"
  for s in identity core ordering chat; do kubectl -n "$NS" exec "deploy/$s" -- node src/scripts/seed-demo.ts | tail -1; done
fi

echo "== Xong: http://$HOST:$INGRESS_PORT  (hộp thư thử: http://$IP:32025)"
