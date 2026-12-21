# Folio

로컬 우선 AI 논문 리더입니다. Electron, React, TypeScript, PDF.js, SQLite로 구현합니다.

## 개발 실행

Mac에서 프로젝트 폴더를 열고 다음 명령을 실행합니다.

```sh
./dev.sh
```

Electron 창과 Vite 개발 서버가 실행됩니다. React 화면은 파일 변경 시 갱신되고 Electron main/preload 변경 시 다시 로드됩니다. 창을 닫고 개발 서버를 종료하려면 터미널에서 Ctrl+C를 누릅니다.

현재 Mac에는 프로젝트 전용 Node 런타임이 `.tools/`에 설치되어 있습니다. 다른 환경에서는 Node.js LTS와 pnpm을 설치한 뒤 `pnpm install`, `pnpm dev`를 실행합니다. Docker는 필요하지 않습니다.

개발용 데이터는 `.folio-dev/`에 저장됩니다. 실제 앱 패키지는 Electron의 앱 데이터 디렉터리를 사용합니다.

## AI 연결

기본 개발용 데모 모드에서는 AI 호출 없이 PDF와 읽기 화면을 테스트할 수 있습니다. 우측 상단 설정에서 **Continue with ChatGPT**를 선택하고 브라우저에서 로그인 및 권한을 승인하면 ChatGPT 구독을 사용하는 공식 OAuth 연결을 시도합니다. 또는 본인의 OpenAI API 키를 연결합니다. 실제 AI를 사용하는 경우 선택한 논문 문장, 주변 문맥, 첨부한 이미지/PDF가 해당 서비스로 전송됩니다. 인증 정보는 Electron의 OS 보안 저장소로 암호화됩니다.

## 검증

```sh
# 프로젝트 전용 Node를 사용할 경우
export PATH="$PWD/.tools/node-v24.12.0-darwin-arm64/bin:$PATH"
npm run test
npm run build
npm run test:e2e
```

공개 PDF로 검증하려면 `FOLIO_REAL_PDF=/path/to/article.pdf npm run test:e2e`로 실행하세요.

macOS 및 Windows 배포 패키지는 각 OS에서 `npm run package:mac`, `npm run package:win`으로 생성할 수 있습니다. 배포 대상에 맞는 코드 서명 및 별도 설치 검증이 필요합니다.
