#!/usr/bin/env bash
# 구글 클라우드에 무료 등급 서버(e2-micro)를 만들고 플랫폼을 설치한다.
# 구글 클라우드 콘솔의 Cloud Shell에서 실행한다.
#
#   bash nccpkorea/google.sh
#
# 다시 실행하면 새 판으로 바꾼다. 올라온 글, 사진, 비밀번호는 그대로 남는다.
# 비밀번호를 잊었을 때:  RESET_PASSWORD=1 bash nccpkorea/google.sh
set -euo pipefail

DOMAIN="${DOMAIN:-nccpkorea.org}"
NAME=nccpkorea REGION=us-west1
PLACE='미국|오리건|구글 클라우드|Google LLC|googlekrsupport@google.com'
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOG="$HOME/nccpkorea-install.log"

say() { printf '\n\033[1m%s\033[0m\n' "$*"; }
die() { printf '\n멈췄습니다: %s\n' "$*" >&2; exit 1; }
run() { "$@" >>"$LOG" 2>&1; }
bad() { printf '\n' >&2; tail -n 12 "$LOG" >&2; die "$1 위에 나온 글을 복사해 물어봐 주세요."; }
again() { local n="$1" i; shift; for i in $(seq "$n"); do run "$@" && return 0; [ "$i" = "$n" ] || sleep 10; done; return 1; }

# 깃허브에서 받은 폴더라면 서버도 같은 저장소를 보고 새 판을 스스로 받는다
REPO="${REPO:-}" COMMIT=""
if [ -z "$REPO" ] && [ -d "$HERE/.git" ]; then
  REPO="$(git -C "$HERE" config --get remote.origin.url || true)"; COMMIT="$(git -C "$HERE" rev-parse HEAD || true)"
fi
[[ "$REPO$COMMIT" =~ ^[A-Za-z0-9:/._-]*$ ]] || die "깃허브 저장소 주소를 확인해 주세요."

command -v gcloud >/dev/null || die "구글 클라우드 콘솔의 Cloud Shell에서 실행해 주세요. https://console.cloud.google.com"
[ -f "$HERE/install.sh" ] && [ -f "$HERE/platform/server.mjs" ] || die "묶음 파일이 다 풀리지 않았습니다. nccpkorea.zip을 다시 올려 주세요."
: > "$LOG"; chmod 600 "$LOG"
export CLOUDSDK_CORE_DISABLE_PROMPTS=1

say "1/5  구글 클라우드 확인"
echo "승인 창이 뜨면 [승인]을 눌러 주세요."
P="${PROJECT:-${DEVSHELL_PROJECT_ID:-$(gcloud config get-value project 2>/dev/null || true)}}"
if [ -z "$P" ] || [ "$P" = "(unset)" ]; then
  mapfile -t L < <(gcloud projects list --filter='lifecycleState:ACTIVE' --format='value(projectId)' 2>>"$LOG")
  case ${#L[@]} in
    0) die "구글 클라우드 가입이 아직 끝나지 않았습니다. 아래 주소에서 카드까지 등록하고 다시 실행해 주세요.
https://console.cloud.google.com/freetrial" ;;
    1) P="${L[0]}" ;;
    *) echo "어느 프로젝트에 만들지 번호를 적어 주세요."; select P in "${L[@]}"; do [ -n "$P" ] && break; done ;;
  esac
fi
export CLOUDSDK_CORE_PROJECT="$P"
echo "프로젝트: $P"
if ! again 2 gcloud services enable compute.googleapis.com; then
  if grep -qi billing "$LOG"; then die "결제 카드가 아직 연결되어 있지 않습니다. 카드를 등록하고 같은 명령을 다시 실행해 주세요.
처음이라면:            https://console.cloud.google.com/freetrial
이미 등록했다면:       https://console.cloud.google.com/billing/linkedaccount?project=$P"; fi
  bad "구글 클라우드에 연결하지 못했습니다."
fi

say "2/5  주소와 방화벽 만들기"
address() { gcloud compute addresses describe "$NAME" --region="$REGION" --format='value(address)' 2>>"$LOG" || true; }
IP="$(address)"
if [ -z "$IP" ]; then
  again 12 gcloud compute addresses create "$NAME" --region="$REGION" --network-tier=STANDARD || bad "서버 주소를 만들지 못했습니다."
  IP="$(address)"
fi
[[ "$IP" =~ ^[0-9]+(\.[0-9]+){3}$ ]] || bad "서버 주소를 읽지 못했습니다."
echo "서버 IP: $IP"
again 6 gcloud compute networks describe default || again 2 gcloud compute networks create default --subnet-mode=auto || bad "네트워크를 만들지 못했습니다."
rule() { run gcloud compute firewall-rules describe "$1" || again 2 gcloud compute firewall-rules create "$1" --network=default --direction=INGRESS --allow="$2" --target-tags="$NAME" || bad "방화벽을 만들지 못했습니다."; }
rule "$NAME-web" tcp:80,tcp:443
run gcloud compute firewall-rules describe default-allow-ssh || rule "$NAME-ssh" tcp:22

say "3/5  서버 만들기"
where() { gcloud compute instances list --filter="name=$NAME" --format='value(zone.basename())' 2>>"$LOG" | head -n 1; }
Z="$(where)"
if [ -z "$Z" ]; then
  for z in "$REGION-b" "$REGION-a" "$REGION-c"; do
    if run gcloud compute instances create "$NAME" --zone="$z" --machine-type=e2-micro \
      --image-family=ubuntu-2404-lts-amd64 --image-project=ubuntu-os-cloud \
      --boot-disk-size=30GB --boot-disk-type=pd-standard \
      --network=default --network-tier=STANDARD --address="$IP" --tags="$NAME" \
      --no-service-account --no-scopes; then Z="$z"; break; fi
    Z="$(where)"; [ -z "$Z" ] || break   # 답은 못 받았지만 서버는 만들어진 때
  done
  [ -n "$Z" ] || bad "서버를 만들지 못했습니다."
  echo "새 서버를 만들었습니다."
else
  echo "만들어 둔 서버를 씁니다."
  [ "$(gcloud compute instances describe "$NAME" --zone="$Z" --format='value(status)' 2>>"$LOG")" = RUNNING ] ||
    run gcloud compute instances start "$NAME" --zone="$Z" || bad "서버를 켜지 못했습니다."
fi
echo "서버가 켜지기를 기다립니다. (1~2분)"
again 24 gcloud compute ssh "$NAME" --zone="$Z" --ssh-flag="-o ConnectTimeout=10" --command=true || bad "서버에 접속하지 못했습니다."

say "4/5  플랫폼 설치 (5~10분)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
tar -C "$HERE" -czf "$T/nccpkorea-up.tgz" install.sh platform
again 3 gcloud compute scp "$T/nccpkorea-up.tgz" "$NAME:nccpkorea-up.tgz" --zone="$Z" || bad "파일을 서버로 옮기지 못했습니다."
gcloud compute ssh "$NAME" --zone="$Z" --ssh-flag="-o ServerAliveInterval=30" --command="set -e; rm -rf nccpkorea-up; mkdir nccpkorea-up; tar -xzf nccpkorea-up.tgz -C nccpkorea-up; rm nccpkorea-up.tgz; sudo env IP=$IP PLACE='$PLACE' REPO=$REPO COMMIT=$COMMIT RESET_PASSWORD=${RESET_PASSWORD:-} bash nccpkorea-up/install.sh $DOMAIN; rm -rf nccpkorea-up" 2>>"$LOG" || bad "설치하다 멈췄습니다."

say "5/5  주소 연결 확인"
open_yet() { curl -fsS -m 10 -o /dev/null --resolve "$DOMAIN:443:$IP" "https://$DOMAIN/" 2>/dev/null; }
for _ in $(seq 10); do sleep 3; open_yet && break; done
if ! open_yet; then
  echo "가비아에 두 줄을 넣으면 보통 몇 분 안에 열립니다."
  echo "이 창을 닫아도 서버가 1분마다 확인해서 스스로 연결합니다."
  for _ in $(seq 180); do sleep 10; open_yet && break; done
fi
if open_yet; then say "열렸습니다: https://$DOMAIN"
else echo "30분 동안 연결되지 않았습니다. 가비아에 넣은 IP가 $IP 인지 확인해 주세요. 맞다면 그대로 두어도 됩니다."; fi
