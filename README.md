# 산삼 길드 길드전 족보 사이트

## 로컬 실행

```powershell
$env:PORT='4174'
$env:ADMIN_PASSWORD='원하는비밀번호'
npm start
```

- 보기 화면: `http://localhost:4174`
- 관리자 화면: `http://localhost:4174/admin`

## Render 배포

이 프로젝트는 로컬에서는 `data/data.json`에 저장하고, Render에서는 `DATABASE_URL`이 있으면 Postgres DB에 저장합니다.

1. 이 `guild-war-site` 폴더를 GitHub 저장소에 올립니다.
2. Render에서 **New +** → **Blueprint**를 선택합니다.
3. GitHub 저장소를 연결합니다.
4. `render.yaml`을 감지하면 Web Service와 Postgres DB가 같이 생성됩니다.
5. 환경 변수 `ADMIN_PASSWORD`에 관리자 비밀번호를 입력합니다.
6. 배포가 끝나면 Render가 제공하는 `https://...onrender.com` 주소로 접속합니다.

## 중요한 운영 메모

- Render에 `DATABASE_URL`이 연결되면 관리자 수정 내용은 Postgres에 저장됩니다.
- 관리자 화면의 **백업 다운로드**로 가끔 JSON 백업을 받아두면 안전합니다.
- 기본 비밀번호 `sinsam1234`는 배포 전에 반드시 바꾸세요.
