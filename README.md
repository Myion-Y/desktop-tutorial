# DesktopMemo

Windows 바탕화면에 포스트잇처럼 여러 개의 메모 창을 띄워 두고, Android 휴대폰(PWA)에서도 Google 드라이브를 통해 실시간으로 확인·수정할 수 있는 개인 메모 앱입니다.

## 주요 기능
- **Windows 바탕화면 포스트잇**: 창 위치·크기·16가지 색상·투명도(35%~100%)·항상 위에 표시 기억
- **자석 정렬 & 일괄 정렬**: 화면 끝 및 다른 메모 가장자리에 자동 도킹(`Shift` 누른 채 드래그 시 임시 해제), 오른쪽/왼쪽 원클릭 일괄 정렬
- **시스템 트레이 & 전역 단축키**:
  - `Ctrl+Alt+N`: 새 메모 만들기
  - `Ctrl+Alt+M`: 모든 메모 앞으로 보이기
  - `Ctrl+Alt+L`: 메모 목록/관리 창 열기
  - Windows 시작 시 자동 실행 지원
- **Google 드라이브 양방향 동기화**: 내 드라이브의 `DesktopMemo/memos.json`에 저장(Windows + Android PWA 공유, 충돌 시 `[충돌 백업]` 복사본 자동 보존)
- **리치 텍스트 & 체크리스트**: 기본 서체 Google Fonts `Noto Sans KR`, 굵게·밑줄·취소선·글자 크기·할 일 체크리스트
- **개별 메모 잠금**: `PBKDF2 + AES-256-GCM` 암호화로 잠긴 메모 내용을 안전하게 보호
- **다크 모드 & 로컬 백업**: 시스템/라이트/다크 테마, JSON 내보내기/가져오기

## 실행 및 빌드 방법

### 1. Windows 데스크톱 앱 실행
```powershell
npm install
npm start
```

Windows 설치 파일(`.exe`) 및 포터블 실행 파일 만들기:
```powershell
npm run dist:win
```
빌드 결과물은 `release/` 폴더에 생성됩니다.

### 2. Android PWA 배포 (GitHub Pages 권장)
1. 이 폴더를 본인 GitHub 저장소에 push하면 `.github/workflows/deploy-pwa.yml`이 자동으로 `dist/`를 GitHub Pages에 배포합니다.
   - GitHub 저장소 `Settings → Pages → Source`를 **GitHub Actions**로 선택해 두세요.
2. Android Chrome에서 배포된 URL을 열고 **홈 화면에 추가(설치)**를 누르면 앱처럼 사용할 수 있습니다.

### 3. Google 드라이브 연결
자세한 설정 절차는 [GOOGLE_DRIVE_SETUP.md](./GOOGLE_DRIVE_SETUP.md)를 참고하세요.
