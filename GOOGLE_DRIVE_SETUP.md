# Google 드라이브 연동 설정 가이드 (DesktopMemo)

Windows 바탕화면 앱과 안드로이드(Android) PWA가 **내 구글 드라이브의 같은 파일(`내 드라이브/DesktopMemo/memos.json`)**을 읽고 수정하려면, 반드시 **하나의 Google Cloud 프로젝트 안에서 두 개의 클라이언트 ID**를 발급해야 합니다.

> **중요**: 서로 다른 Google Cloud 프로젝트에서 만든 클라이언트는 `drive.file` 권한 정책상 상대방이 만든 파일을 볼 수 없습니다. 반드시 아래 순서대로 **같은 프로젝트** 안에 만들어 주세요.

---

## 1단계: Google Cloud 프로젝트 및 Drive API 활성화
1. [Google Cloud Console](https://console.cloud.google.com/)에 로그인합니다.
2. 상단 프로젝트 선택기 → **새 프로젝트** → 이름 예: `DesktopMemo-Personal` → 만들기.
3. 좌측 메뉴 **API 및 서비스 → 라이브러리**로 이동합니다.
4. `Google Drive API`를 검색해 **사용(Enable)**을 누릅니다.

---

## 2단계: OAuth 동의 화면 설정 (7일 만료 방지 핵심)
1. **API 및 서비스 → OAuth 동의 화면**으로 이동합니다.
2. **시작하기 / 구성**:
   - 앱 이름: `DesktopMemo`
   - 사용자 지원 이메일: 본인 Gmail
   - 대상(Audience): **외부(External)** 선택
   - 개발자 연락처 정보: 본인 Gmail
3. 좌측 **데이터 액세스(Scopes)**에서 `https://www.googleapis.com/auth/drive.file` 스코프를 추가합니다(선택 사항이지만 권장).
4. **대상(Audience)** 화면에서 **게시 상태**를 **테스트(Testing)**에서 **`앱 게시(Publish App)` → 프로덕션(In production)**으로 변경합니다.
   - 개인용 앱은 Google 심사를 제출하지 않아도 됩니다!
   - 프로덕션으로 바꾸면 Windows의 Refresh Token이 **7일마다 만료되지 않고 계속 유지**됩니다.
   - 첫 로그인 시 "Google에서 확인하지 않은 앱" 경고가 뜨면 **고급 → DesktopMemo(으)로 이동(안전하지 않음)**을 눌러 본인이 만든 앱을 승인하세요.

---

## 3단계: OAuth 클라이언트 2개 만들기 (같은 프로젝트 안)

**API 및 서비스 → 사용자 인증 정보 → + 사용자 인증 정보 만들기 → OAuth 클라이언트 ID**

### A. Windows 바탕화면 앱용 (`데스크톱 앱`)
- 애플리케이션 유형: **데스크톱 앱**
- 이름: `DesktopMemo-Windows`
- 생성 후 표시되는 **클라이언트 ID**와 **클라이언트 보안 비밀번호(Client Secret)**를 복사해 둡니다.
- Windows 앱의 `설정` → `Google 데스크톱 앱 클라이언트 ID` / `클라이언트 보안 비밀번호`에 붙여넣고 `Google 드라이브 연결`을 누릅니다.

### B. Android PWA용 (`웹 애플리케이션`)
- 애플리케이션 유형: **웹 애플리케이션**
- 이름: `DesktopMemo-Android-PWA`
- **승인된 자바스크립트 원본(Authorized JavaScript origins)**에 모바일 앱이 올라간 주소를 **끝 슬래시(`/`) 없이** 추가합니다.
  - 예: GitHub Pages 사용 시 `https://내아이디.github.io`
  - 예: Cloudflare Pages 사용 시 `https://내앱.pages.dev`
  - 로컬 테스트용: `http://127.0.0.1:4173`, `http://localhost:5173`
- 생성 후 **클라이언트 ID**를 복사해 Android PWA의 `설정` → `Google 웹 애플리케이션 클라이언트 ID`에 넣고 `Google 드라이브 연결`을 누릅니다. (또는 GitHub Repository Secrets에 `VITE_GOOGLE_WEB_CLIENT_ID`로 저장해 두면 매번 입력하지 않아도 됩니다.)

---

## 4단계: Android 휴대폰에 앱으로 설치하기 (PWA)
1. Android 휴대폰의 **Chrome** 브라우저로 배포된 주소(예: `https://내아이디.github.io/desktop-memo/`)에 접속합니다.
2. 우상단 **⋮ 메뉴 → 홈 화면에 추가 → 설치**를 누릅니다.
3. 홈 화면에 생성된 **DesktopMemo** 아이콘으로 실행하면 일반 앱처럼 전체 화면으로 열리며, 오프라인에서도 메모를 보고 작성한 뒤 온라인 복귀 시 자동 동기화됩니다.
