#!/usr/bin/env bash
# Test a trusted Nile Valley DOKS module in a private, local-only root.
set -euo pipefail
umask 077
module=$(realpath "${1:?pass the Nile Valley infra/modules/doks path}")
cd "$(dirname "$0")/.."
driver=${DRIVER:-fixture}
case "$driver" in fixture|kind|k3d) ;; *) exit 2 ;; esac
work=$(mktemp -d)
cleanup() {
  if [[ -n ${server:-} ]]; then
    kill "$server" 2>/dev/null || true
    wait "$server" || true
  fi
  rm -rf -- "$work"
}
trap cleanup EXIT
cp "$module"/{main.tf,variables.tf,versions.tf,outputs.tf,.terraform.lock.hcl} "$work/"
DRIVER="$driver" PORT=0 AUTO_DRAIN=1 bun src/server.ts >"$work/server.log" &
server=$!
for _ in {1..120}; do
  kill -0 "$server"
  port=$(jq -r 'select(.event=="listening")|.port' "$work/server.log")
  [[ -n $port ]] && break
  sleep 0.25
done
[[ $port =~ ^[1-9][0-9]{0,4}$ ]]
url="http://127.0.0.1:$port"
admin="$url/_digitalpuddle"
control() { curl -q --noproxy '*' -fsS "$admin/$1"; }
control health | jq -e '.ready' >/dev/null
curl -q --noproxy '*' -fsS --data-binary @scenarios/happy.json "$admin/scenario" >/dev/null
cd "$work"
cat >local.tf <<HCL
provider "digitalocean" {
  token = "local-simulator-only"
  api_endpoint = "$url"
}
HCL
cat >cleanup_override.tf <<'HCL'
resource "digitalocean_kubernetes_cluster" "this" {
  lifecycle {
    prevent_destroy = false
  }
}
HCL
cat >terraform.tfvars <<'HCL'
cluster_name = "preview"
region = "nyc1"
expose_kubeconfig = true
node_pools = [{
  name = "default", size = "s-2vcpu-2gb", node_count = 2,
  auto_scale = false, min_nodes = 2, max_nodes = 2, tags = []
}]
HCL
# Exclude ambient CLI arguments, workspace selection and cloud credentials.
run() {
  env -i PATH="$PATH" HOME="$HOME" NO_PROXY=127.0.0.1 TF_IN_AUTOMATION=1 TF_INPUT=0 tofu "$@"
}
run init -backend=false -lockfile=readonly -no-color
run apply -auto-approve -no-color
run plan -detailed-exitcode -no-color
run output -raw kubeconfig >config
test -s config
endpoint=$(run output -raw endpoint)
[[ $endpoint =~ ^https://127\.0\.0\.1:[0-9]+$ ]]
grep -Fq "$endpoint" config
if [[ $driver != fixture ]]; then
  kubectl --kubeconfig="$work/config" --request-timeout=30s get nodes -o json |
    jq -e 'any(.items[].status.conditions[]; .type=="Ready" and .status=="True")' >/dev/null
fi
run destroy -auto-approve -no-color
for _ in {1..300}; do
  if control resources/leaks | jq -e '.clean' >/dev/null; then break; fi
  sleep 1
done
control resources/leaks | jq -e '.clean and (.tombstoned|length)==1'
control journal | jq -e '[.[]|select(.kind=="engine-call")|.detail]==["create","delete"]'
echo "DOKS lifecycle passed ($driver)"
