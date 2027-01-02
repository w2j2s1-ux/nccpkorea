# 시민참여기본법 플랫폼

https://nccpkorea.org 홈페이지를 보관하는 곳. `main`에 올리면 서버가 4분 안에 스스로 받아 간다.

## 들어 있는 것

| 이름 | 하는 일 |
|---|---|
| `platform/server.mjs` | 서버. Node.js 18 이상이면 되고 따로 설치할 것이 없다 |
| `platform/public/` | 화면, 사진, 내려받는 자료 |
| `platform/public/js/data.js` | 화면에 나오는 글. 한 줄에 한 건 |
| `google.sh` | 구글 클라우드에 서버를 만들고 설치 |
| `install.sh` | 우분투 24.04 서버에 설치. 다시 실행하면 새 판으로 바꾸고 글은 남긴다 |
| `test/` | 올리기 전에 돌려 보는 시험 |
| `tools/downloads.py` | 법안 PDF, 회의 기록 PDF, 언론보도와 참여단체 표 다시 만들기 |

방문자가 올린 글, 신청서, 관리자 비밀번호, 방문 통계는 서버의 `/var/lib/nccpkorea`에만 있다. 이 저장소에는 올리지 않는다.

## 통계

관리 화면의 통계에서 방문자, 내려받기, 댓글을 비롯한 참여 수를 본다. 서버가 날마다 숫자만 `stats.json`에 남긴다. 이름과 접속 주소는 적지 않고, 같은 사람을 두 번 세지 않으려고 쓰는 번호는 날이 바뀌면 지운다. 관리자로 로그인한 사람과 검색 로봇은 세지 않는다. 방문과 내려받기는 2027년 1월 2일부터 센다.

## 새 판이 나가는 순서

1. `main`에 올린다.
2. 서버가 3분마다 저장소를 보고, 바뀐 것이 있으면 `platform` 폴더만 받는다.
3. 새 판을 따로 켜 본다. 켜지지 않으면 쓰던 판을 그대로 둔다.
4. 화면만 바뀌었으면 끄지 않고 바꾼다. 서버 프로그램이 바뀌었으면 껐다 켠다. 그동안 들어온 사람은 몇 초 기다렸다가 화면을 본다.

지금 어떤 판인지는 https://nccpkorea.org/version.json 에 나온다. `commit`은 쓰고 있는 판, `skipped`와 `why`는 켜지 못한 판과 까닭이다.

되돌리기: 잘못 올린 커밋을 `git revert`로 되돌려 올린다.

`install.sh`와 `google.sh`를 고친 것은 저절로 반영되지 않는다. 구글 클라우드의 Cloud Shell에서 아래를 한 번 실행한다.

    rm -rf nccpkorea; git clone --depth 1 https://github.com/w2j2s1-ux/nccpkorea && bash nccpkorea/google.sh

## 다른 서버로 옮기기

우분투 24.04 서버에서 아래를 실행한다.

    git clone --depth 1 https://github.com/w2j2s1-ux/nccpkorea && sudo bash nccpkorea/install.sh nccpkorea.org

글을 옮기려면 예전 서버의 `/var/lib/nccpkorea` 폴더를 새 서버의 같은 곳에 넣고 `chown -R nccp-web:nccp-web /var/lib/nccpkorea`를 실행한다. 마지막으로 가비아 DNS의 A 레코드 두 줄을 새 서버의 IP로 바꾼다.

서버가 나라 밖에 있으면 `sudo env PLACE='나라|지역|서비스|회사|메일' bash …`로 실행한다. 신청서에 나라 밖 보관 동의 칸이 생긴다.

## 내 컴퓨터에서 보기

    cd platform && node server.mjs

http://localhost:8080 을 연다. 관리자 비밀번호는 처음 켤 때 한 번 나온다.
