#!/usr/bin/env bash
# 시민참여기본법 플랫폼을 우분투 24.04 서버에 설치한다.
# 다시 실행하면 새 판으로 바꾼다. 올라온 글, 사진, 비밀번호는 그대로 남는다.
#
#   sudo bash install.sh nccpkorea.org
#
# 앞에 붙일 수 있는 값 (예: sudo env RESET_PASSWORD=1 bash install.sh nccpkorea.org)
#   IP=1.2.3.4          이 서버의 공인 IP. 비워 두면 스스로 찾는다
#   PLACE='나라|지역|서비스|회사|메일'   서버가 나라 밖에 있을 때. 신청할 때 보관 동의를 따로 받는다
#   RESET_PASSWORD=1    관리자 비밀번호를 새로 만든다
#   REPO=https://github.com/이름/저장소   깃허브에 새 판이 올라오면 스스로 받는다. REPO=none 이면 그만둔다
#                       깃허브에서 받은 폴더에서 실행하면 적지 않아도 된다
set -euo pipefail

DOMAIN="${1:-nccpkorea.org}"
APP=/opt/nccpkorea DATA=/var/lib/nccpkorea ENVF=/etc/nccpkorea.env WHO=nccp-web PORT=8080
LOG=/var/log/nccpkorea-install.log
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

say() { printf '\n\033[1m%s\033[0m\n' "$*"; }
die() { printf '\n멈췄습니다: %s\n' "$*" >&2; exit 1; }
run() { "$@" >>"$LOG" 2>&1 || { tail -n 15 "$LOG" >&2; die "위에 나온 글을 복사해 물어봐 주세요. (${1##*/})"; }; }

[ "$(id -u)" = 0 ] || die "sudo bash install.sh 로 실행해 주세요."
[[ "$DOMAIN" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$ ]] || die "도메인을 소문자로 적어 주세요. 예: nccpkorea.org"
[ -f "$HERE/platform/server.mjs" ] || die "platform 폴더가 없습니다. 묶음 파일을 다시 풀어 주세요."
REPO="${REPO:-}" COMMIT="${COMMIT:-}" UENV=/etc/nccpkorea-update.env
if [ -z "$REPO" ] && [ -f "$HERE/.git/config" ]; then
  REPO="$(sed -n 's/^[[:space:]]*url = //p' "$HERE/.git/config" | head -n 1)"
  COMMIT="$(git -c safe.directory='*' -C "$HERE" rev-parse HEAD 2>/dev/null || true)"
fi
if [ -z "$REPO" ] && [ -f "$UENV" ]; then REPO="$(sed -n 's/^REPO=//p' "$UENV")"; fi
REPO="${REPO%/}"; REPO="${REPO%.git}"; if [ "$REPO" = none ]; then REPO=""; fi
[ -z "$REPO" ] || [[ "$REPO" =~ ^https://github\.com/[A-Za-z0-9-]+/[A-Za-z0-9._-]+$ ]] || die "깃허브 저장소 주소를 확인해 주세요. 예: https://github.com/이름/nccpkorea"
[[ "$COMMIT" =~ ^[0-9a-f]{40,64}$ ]] || COMMIT=""
command -v apt-get >/dev/null || die "우분투 24.04 서버에서 실행해 주세요."
: > "$LOG"; chmod 600 "$LOG"

say "서버 1/4  필요한 프로그램 설치 (몇 분 걸림)"
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a
command -v cloud-init >/dev/null && timeout 300 cloud-init status --wait >>"$LOG" 2>&1 || true
# 메모리가 작은 서버는 설치하다 멈출 수 있어 디스크 1GB를 보조 메모리로 쓴다
if [ "$(awk '/^MemTotal/{print $2}' /proc/meminfo)" -lt 1600000 ] && [ -z "$(swapon --show --noheadings 2>/dev/null)" ] && [ ! -e /swapfile ]; then
  if { fallocate -l 1G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile; } >>"$LOG" 2>&1; then
    grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  else rm -f /swapfile; fi
fi
dpkg --configure -a >>"$LOG" 2>&1 || true   # 지난번에 설치하다 끊겼을 때
for n in $(seq 20); do apt-get -q update >>"$LOG" 2>&1 && break; [ "$n" = 20 ] || sleep 15; done   # 서버가 처음 켜지면 스스로 업데이트하느라 잠겨 있을 수 있다
run apt-get -o DPkg::Lock::Timeout=1200 -q install -y --no-install-recommends nodejs caddy curl ca-certificates bind9-dnsutils unattended-upgrades tzdata git
[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 18 ] || die "우분투 24.04 서버가 필요합니다."
# 보안 업데이트는 날마다 스스로 설치하고, 다시 켜야 할 때는 한국 시간 새벽 4시에 켠다
cat > /etc/apt/apt.conf.d/52nccpkorea <<EOF
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "$(date -d 'TZ="Asia/Seoul" 04:00' +%H:%M)";
EOF

say "서버 2/4  플랫폼 옮기기"
exec 9>/run/lock/nccpkorea.lock; flock -w 900 9 || die "새 판을 받는 중입니다. 몇 분 뒤에 다시 실행해 주세요."
id "$WHO" >/dev/null 2>&1 || run useradd --system --home-dir "$DATA" --no-create-home --shell /usr/sbin/nologin "$WHO"
install -d -m 700 -o "$WHO" -g "$WHO" "$DATA"
rm -rf "$APP.new"; mkdir -p "$APP.new"
cp -r "$HERE/platform/." "$APP.new/"; rm -rf "$APP.new/data"
if [ -n "$REPO" ] && [ -n "$COMMIT" ]; then echo "$COMMIT" > "$APP.new/VERSION"; fi
chown -R root:root "$APP.new"; chmod -R u=rwX,go=rX "$APP.new"

say "서버 3/4  플랫폼 켜기"
if [ -z "${PLACE+x}" ] && [ -f "$ENVF" ]; then PLACE="$(sed -n 's/^PLACE="\(.*\)"$/\1/p' "$ENVF")"; fi
PLACE="${PLACE:-}"; PLACE="${PLACE//[\"\\\$\`]/}"
( umask 077; cat > "$ENVF" <<EOF
HOST=127.0.0.1
PORT=$PORT
DATA_DIR=$DATA
SITE_URL=https://$DOMAIN
HTTPS=1
PROXY=1
PLACE="$PLACE"
EOF
)
SAFE="UMask=0077
NoNewPrivileges=yes
CapabilityBoundingSet=
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectControlGroups=yes
RestrictSUIDSGID=yes
LockPersonality=yes"
cat > /etc/systemd/system/nccpkorea.service <<EOF
[Unit]
Description=nccpkorea platform
After=network.target

[Service]
User=$WHO
Group=$WHO
WorkingDirectory=$APP
EnvironmentFile=$ENVF
ExecStart=/usr/bin/node server.mjs
Restart=always
RestartSec=3
TimeoutStopSec=30
$SAFE
ReadWritePaths=$DATA

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl stop nccpkorea 2>/dev/null || true
rm -rf "$APP.old"; if [ -d "$APP" ]; then mv "$APP" "$APP.old"; fi
mv "$APP.new" "$APP"
PW=""
if [ ! -s "$DATA/db.json" ] || [ "${RESET_PASSWORD:-}" = 1 ]; then
  PW="$(node -e 'const c="abcdefghjkmnpqrstuvwxyz23456789",r=require("crypto").randomInt;console.log(Array.from({length:4},()=>Array.from({length:4},()=>c[r(c.length)]).join("")).join("-"))')"
  ( cd "$APP" && DATA_DIR="$DATA" NEW_PASSWORD="$PW" runuser -u "$WHO" -- node server.mjs --password ) >>"$LOG" 2>&1 || { tail -n 15 "$LOG" >&2; die "관리자 비밀번호를 만들지 못했습니다."; }
fi
up() { local _; for _ in $(seq 40); do curl -fsS -m 5 -o /dev/null "http://127.0.0.1:$PORT/" 2>/dev/null && return 0; sleep 1; done; return 1; }
systemctl enable -q nccpkorea; systemctl restart nccpkorea
if ! up; then
  journalctl -u nccpkorea -n 15 --no-pager >&2 || true
  if [ -d "$APP.old" ]; then rm -rf "$APP"; mv "$APP.old" "$APP"; systemctl restart nccpkorea; die "새 판이 켜지지 않아 쓰던 판으로 되돌렸습니다. 위에 나온 글을 복사해 물어봐 주세요."; fi
  die "플랫폼이 켜지지 않았습니다. 위에 나온 글을 복사해 물어봐 주세요."
fi
rm -rf "$APP.old"
exec 9>&-

say "서버 4/4  주소 연결 준비"
IP="${IP:-$(curl -4fsS -m 10 https://checkip.amazonaws.com 2>/dev/null | tr -d '[:space:]' || true)}"
[[ "$IP" =~ ^[0-9]+(\.[0-9]+){3}$ ]] || die "이 서버의 공인 IP를 찾지 못했습니다. sudo env IP=서버IP bash install.sh $DOMAIN 으로 다시 실행해 주세요."
printf 'DOMAIN=%s\nIP=%s\nPORT=%s\n' "$DOMAIN" "$IP" "$PORT" > /etc/nccpkorea-link.env
cat > /usr/local/sbin/nccpkorea-link <<'EOF'
#!/usr/bin/env bash
# 도메인이 이 서버를 가리키는지 보고, 맞으면 https를 켠다. 연결될 때까지 1분마다 실행된다.
# 끝날 때 값: 0 모두 연결, 3 www만 남음, 4 아직
set -u
. /etc/nccpkorea-link.env
F=/etc/caddy/Caddyfile

seen() {  # 이름이 지금 가리키는 IP. 도메인을 맡은 서버에 바로 물어 예전 값에 속지 않는다
  local s a
  for s in $(dig +short +time=3 +tries=1 NS "$DOMAIN" 2>/dev/null | grep -Ex '[A-Za-z0-9.-]+\.' | head -n 4); do
    a="$(dig +short +time=3 +tries=1 A "$1" "@$s" 2>/dev/null | grep -Ex '[0-9]+(\.[0-9]+){3}' | sort -u | xargs)"
    [ -n "$a" ] && { echo "$a"; return; }
  done
  curl -fsS -m 10 "https://dns.google/resolve?name=$1&type=A" 2>/dev/null | tr -d '[:space:]' |
    grep -oE '"type":1,"TTL":[0-9]+,"data":"[0-9.]+"' | grep -oE '[0-9]+(\.[0-9]+){3}' | sort -u | xargs
}

a="$(seen "$DOMAIN")"; w="$(seen "www.$DOMAIN")"
if [ "$a" != "$IP" ]; then echo "아직 연결 전. $DOMAIN: ${a:-값 없음}, 이 서버: $IP"; exit 4; fi

t="$(mktemp)"
{
  printf '# nccpkorea-link가 만든 파일\n{\n\tservers {\n\t\tprotocols h1 h2\n\t}\n}\n\n'
  printf '%s {\n\treverse_proxy 127.0.0.1:%s {\n\t\tlb_try_duration 30s\n\t}\n\theader {\n\t\tStrict-Transport-Security "max-age=2592000"\n\t\t-Server\n\t}\n}\n' "$DOMAIN" "$PORT"
  if [ "$w" = "$IP" ]; then printf '\nwww.%s {\n\tredir https://%s{uri} permanent\n}\n' "$DOMAIN" "$DOMAIN"; fi
} > "$t"
if ! cmp -s "$t" "$F" || ! systemctl is-active -q caddy; then
  install -m 644 "$t" "$F"
  systemctl enable -q caddy 2>/dev/null; systemctl restart caddy
fi
rm -f "$t"
if [ "$w" != "$IP" ]; then echo "$DOMAIN 연결됨. www.$DOMAIN: ${w:-값 없음}, 이 서버: $IP"; exit 3; fi
systemctl disable -q --now nccpkorea-link.timer 2>/dev/null
echo "$DOMAIN, www.$DOMAIN 모두 연결됨"
EOF
chmod 755 /usr/local/sbin/nccpkorea-link
cat > /etc/systemd/system/nccpkorea-link.service <<EOF
[Unit]
Description=nccpkorea domain check
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/nccpkorea-link
SuccessExitStatus=3 4
EOF
cat > /etc/systemd/system/nccpkorea-link.timer <<EOF
[Unit]
Description=nccpkorea domain check every minute

[Timer]
OnBootSec=30
OnActiveSec=60
OnUnitActiveSec=60
AccuracySec=5

[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
# 우리가 만든 설정이 아직 없으면 caddy를 꺼 둔다. 도메인보다 먼저 켜지면 인증서를 받다가 실패한다
grep -q nccpkorea-link /etc/caddy/Caddyfile 2>/dev/null || systemctl disable -q --now caddy 2>/dev/null || true
systemctl enable -q nccpkorea-link.timer; systemctl restart nccpkorea-link.timer
linked=0; msg="$(/usr/local/sbin/nccpkorea-link)" || linked=$?

# 깃허브에 새 판이 올라오면 스스로 받는다
systemctl disable -q --now nccpkorea-update.timer 2>/dev/null || true
if [ -z "$REPO" ]; then rm -f "$UENV"; else
id nccp-git >/dev/null 2>&1 || run useradd --system --home-dir /nonexistent --no-create-home --shell /usr/sbin/nologin nccp-git
printf 'REPO=%s\nBRANCH=%s\n' "$REPO" "${BRANCH:-main}" > "$UENV"
cat > /usr/local/sbin/nccpkorea-update <<'EOF'
#!/usr/bin/env bash
# 깃허브 저장소를 보고 새 판이 있으면 홈페이지를 바꾼다. 3분마다 실행된다.
# 새 판은 먼저 따로 켜 본다. 켜지지 않으면 쓰던 판을 그대로 둔다.
# 저장소에 든 것 가운데 platform 폴더만 쓴다. 결과는 https://도메인/version.json 에 남긴다.
set -uo pipefail
. /etc/nccpkorea-update.env
APP=/opt/nccpkorea DATA=/var/lib/nccpkorea S=/var/lib/nccpkorea-git WHO=nccp-web PORT=8080 TRY=8099
G="$S/repo"
exec 9>/run/lock/nccpkorea.lock; flock -w 900 9 || exit 0

git_() { setpriv --reuid=nccp-git --regid=nccp-git --clear-groups --no-new-privs env -i HOME="$G" PATH=/usr/bin:/bin LANG=C.UTF-8 GIT_TERMINAL_PROMPT=0 timeout 900 git -C "$G" -c gc.autoDetach=false "$@" 9>&-; }
version() { cat "$APP/VERSION" 2>/dev/null || true; }
note() {  # 지금 쓰는 판과 마지막으로 확인한 때. 켜지 못한 판이 있으면 함께 적는다
  local t="$APP/public/.version.tmp"
  printf '{"commit":"%s","at":"%s","checked":"%s","skipped":"%s","why":"%s"}\n' "$(version)" "$(date -u -r "$APP/VERSION" +%FT%TZ 2>/dev/null)" "$(date -u +%FT%TZ)" "${1:-}" "${2:-}" > "$t" && chmod 644 "$t" && mv "$t" "$APP/public/version.json"
}
fail() {  # 같은 판은 세 번까지만 다시 해 본다. $2가 있으면 다시 해 보지 않는다
  local k="${2:-1}"; if [ "$new" = "$bad" ]; then k=$((n + 1)); fi
  printf '%s %s %s\n' "$new" "$k" "$1" > "$S/skipped"; rm -rf "$APP.new"; note "$new" "$1"
  echo "새 판 ${new:0:7}을 켜지 않고 쓰던 판을 그대로 둡니다: $1"; exit 0
}
alive() { local _; for _ in $(seq 40); do curl -fsS -m 5 -o /dev/null "http://127.0.0.1:$1/" 2>/dev/null && curl -fsS -m 5 -o /dev/null "http://127.0.0.1:$1/api/state" 2>/dev/null && return 0; if [ -n "${2:-}" ] && systemctl is-failed -q "$2"; then return 1; fi; sleep 1; done; return 1; }

if [ ! -d "$APP" ] && [ -d "$APP.old" ]; then mv "$APP.old" "$APP"; systemctl restart nccpkorea; fi   # 바꾸다가 서버가 꺼졌을 때
install -d -m 755 "$S"; [ -d "$G/objects" ] || { rm -rf "$G"; install -d -m 700 -o nccp-git -g nccp-git "$G"; git_ init -q --bare; }
new="$(git_ ls-remote "$REPO.git" "refs/heads/$BRANCH" 2>/dev/null | cut -f1)"
[[ "$new" =~ ^[0-9a-f]{40,64}$ ]] || { echo "깃허브에 연결하지 못했습니다. 3분 뒤에 다시 봅니다."; exit 0; }
if [ "$new" = "$(version)" ]; then rm -f "$S/skipped"; note; echo "지금 쓰는 판이 가장 새 판입니다. ${new:0:7}"; exit 0; fi
bad="" n=0 why=""; [ ! -f "$S/skipped" ] || read -r bad n why < "$S/skipped"
if [ "$new" = "$bad" ] && [ "$n" -ge 3 ]; then note "$bad" "$why"; exit 0; fi

git_ fetch -q --depth 1 --no-tags "$REPO.git" "+refs/heads/$BRANCH:refs/heads/live" || { rm -rf "$G"; echo "새 판을 받다가 끊겼습니다. 3분 뒤에 다시 받습니다."; exit 0; }
new="$(git_ rev-parse refs/heads/live)"
git_ cat-file -e "$new:platform/server.mjs" 2>/dev/null && git_ cat-file -e "$new:platform/public/index.html" 2>/dev/null || fail "필요한 파일이 없음"
[ -z "$(git_ ls-tree -r "$new" -- platform | grep -v '^100' | head -n 1)" ] || fail "올릴 수 없는 파일이 섞여 있음"
rm -rf "$APP.new"; mkdir -m 755 "$APP.new"
git_ archive --format=tar "$new:platform" | tar -x --no-same-owner --no-same-permissions -C "$APP.new" || fail "파일을 풀지 못함"
chown -R root:root "$APP.new"; chmod -R u=rwX,go=rX "$APP.new"
( cd "$APP.new" && find . -type f -print0 | while IFS= read -r -d '' f; do cmp -s "$f" "$APP/$f" && touch -r "$APP/$f" "$f"; done )   # 그대로인 파일은 방문자가 다시 받지 않게
node -e 'const f=require("fs"),v=require("vm");for(const p of process.argv.slice(1))new v.Script(f.readFileSync(p,"utf8"),{filename:p})' "$APP.new"/public/js/*.js 2>/dev/null || fail "화면 프로그램에 틀린 곳이 있음"

systemctl stop nccpkorea-try 2>/dev/null; systemctl reset-failed nccpkorea-try 2>/dev/null
systemctl start nccpkorea-try; ok=0; alive "$TRY" nccpkorea-try && ok=1; systemctl stop nccpkorea-try 2>/dev/null
[ "$ok" = 1 ] || fail "시험 삼아 켜 보니 켜지지 않음"

echo "$new" > "$APP.new/VERSION"; chmod 644 "$APP.new/VERSION"
restart=1; if cmp -s "$APP/server.mjs" "$APP.new/server.mjs" && systemctl is-active -q nccpkorea; then restart=0; fi   # 화면만 바뀌었으면 껐다 켜지 않는다
rm -rf "$APP.old"
if [ "$restart" = 1 ]; then
  install -o "$WHO" -g "$WHO" -m 600 "$DATA/db.json" "$DATA/update-$(date +%F)-${new:0:7}.json"
  systemctl stop nccpkorea
fi
if [ -d "$APP" ]; then mv "$APP" "$APP.old"; fi
mv "$APP.new" "$APP"
[ "$restart" = 0 ] || systemctl start nccpkorea
if ! alive "$PORT"; then
  systemctl stop nccpkorea; rm -rf "$APP"; mv "$APP.old" "$APP"; systemctl start nccpkorea
  fail "바꾼 뒤 켜지지 않음" 3
fi
rm -rf "$APP.old" "$S/skipped"; note
echo "새 판을 켰습니다. ${new:0:7}"
EOF
chmod 755 /usr/local/sbin/nccpkorea-update
cat > /etc/systemd/system/nccpkorea-try.service <<EOF
[Unit]
Description=nccpkorea new version trial

[Service]
User=$WHO
Group=$WHO
WorkingDirectory=$APP.new
EnvironmentFile=$ENVF
RuntimeDirectory=nccpkorea-try
RuntimeDirectoryMode=0700
ExecStartPre=+/usr/bin/install -o $WHO -g $WHO -m 600 $DATA/db.json /run/nccpkorea-try/db.json
ExecStart=/usr/bin/env PORT=8099 DATA_DIR=/run/nccpkorea-try /usr/bin/node server.mjs
RuntimeMaxSec=120
TimeoutStopSec=20
$SAFE
EOF
cat > /etc/systemd/system/nccpkorea-update.service <<EOF
[Unit]
Description=nccpkorea update from GitHub
After=network-online.target nccpkorea.service
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/nccpkorea-update
TimeoutStartSec=1800
Nice=5
EOF
cat > /etc/systemd/system/nccpkorea-update.timer <<EOF
[Unit]
Description=nccpkorea update check every 3 minutes

[Timer]
OnBootSec=2min
OnActiveSec=3min
OnUnitActiveSec=3min
AccuracySec=15

[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
git_msg="$(/usr/local/sbin/nccpkorea-update)" || true
systemctl enable -q nccpkorea-update.timer; systemctl restart nccpkorea-update.timer
fi

line="────────────────────────────────────────"
printf '\n%s\n' "$line"
if [ "$linked" = 0 ]; then printf '새 판을 켰습니다. https://%s\n' "$DOMAIN"
else
  printf '플랫폼을 켰습니다. 가비아 DNS 관리툴에 아래 두 줄을 넣어 주세요.\n\n'
  printf '  타입 A    호스트 @      값/위치 %s\n' "$IP"
  printf '  타입 A    호스트 www    값/위치 %s\n\n' "$IP"
  printf '지금 상태: %s\n' "$msg"
fi
if [ -n "$PW" ]; then
  printf '\n관리자 화면  https://%s/#admin\n아이디       admin\n비밀번호     %s\n\n비밀번호는 다시 보여 주지 않습니다. 지금 적어 두세요.\n' "$DOMAIN" "$PW"
fi
if [ -n "$REPO" ]; then printf '\n깃허브 저장소와 연결했습니다. 새 판이 올라오면 3분 안에 스스로 받습니다.\n%s\n%s\n' "$REPO" "${git_msg:-}"; fi
printf '%s\n' "$line"
