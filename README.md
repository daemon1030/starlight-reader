# StarLight

<img src="src/renderer/src/assets/starlight.png" alt="StarLight" width="88">

**AI-powered desktop research paper reader with side-by-side translation, contextual chat, and a personal library.**

StarLight는 논문을 읽고 번역하며 AI와 질의응답할 수 있는 로컬 우선 데스크톱 앱입니다. Electron, React, TypeScript, PDF.js, SQLite로 구성되어 있으며 macOS와 Windows용 설치 패키지를 만들 수 있습니다.

## 주요 기능

- PDF 연속 스크롤, 페이지 이동, 확대·축소 및 여러 논문 탭
- 원문과 페이지별 한국어 번역을 나란히 읽기, 번역 영역 독립 스크롤 및 문장 동기화
- 전체 논문·현재 페이지 번역 및 번역 결과 캐싱
- 논문 문맥 기반 AI 질문, 그림·표·수식 영역 질문, PDF 첨부
- 논문별 여러 AI 대화 세션, 이전 질문과 답변을 포함한 멀티턴 대화
- 폴더와 하위 폴더로 구성된 라이브러리, 논문 저장·이름 변경·검색
- 논문별 메모 및 하이라이트, 읽던 위치와 열린 탭 복원

## 개발 환경

- Node.js 24 LTS (검증 버전 24.12.0)
- pnpm 11 (검증 버전 11.25.0)
- macOS 또는 Windows

Node.js와 pnpm을 설치한 뒤 저장소를 내려받고 프로젝트 폴더에서 실행하세요. pnpm이 없다면 Node.js를 설치한 후 `npm install -g pnpm@11`을 실행할 수 있습니다.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Electron 창과 Vite 개발 서버가 열립니다. React 코드 변경은 화면에 즉시 반영되고, Electron의 main/preload 변경 시 앱이 다시 로드됩니다. 개발 서버를 종료하려면 터미널에서 Ctrl+C를 누르세요.

macOS에서는 다음 스크립트도 사용할 수 있습니다.

```sh
./dev.sh
```

이 스크립트는 프로젝트 전용 Node 런타임이 설치되어 있으면 이를 사용하고 개발 데이터는 `.folio-dev/`에 저장합니다. Windows에서는 위의 `pnpm dev` 명령을 사용하세요. Docker는 필요하지 않습니다.

## AI 연결

StarLight는 세 가지 AI 연결 방식을 제공합니다. 오른쪽 상단 환경 설정에서 선택할 수 있습니다.

| 방식              | 사용 방법                                                                                                                                 |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 개발용 데모       | 외부 AI 호출 없이 번역 표시, 질문 UI와 대화 저장 등 앱 동작을 테스트합니다.                                                               |
| ChatGPT 구독 계정 | **Continue with ChatGPT**를 눌러 브라우저에서 로그인하고 구독 사용 권한을 승인합니다. 연결된 계정에서 제공되는 모델을 선택할 수 있습니다. |
| OpenAI API 키     | 본인의 OpenAI API 키를 등록하고 모델을 선택합니다. API 사용에는 해당 계정의 과금 및 모델 사용 조건이 적용됩니다.                          |

논문 번역과 AI 질문을 실제로 실행하려면 ChatGPT 계정 또는 OpenAI API 키의 유효한 연결이 필요합니다. 연결 권한과 사용 가능 모델은 계정에 따라 달라질 수 있습니다.

### 사용 방법

1. PDF를 열고 라이브러리에 저장하거나 열린 탭에서 읽습니다.
2. 각 페이지 옆 **페이지 번역** 또는 **모든 페이지 시작** 버튼을 눌러 번역합니다.
3. **AI 질문** 패널에서 질문하거나 PDF의 문장 또는 영역을 선택합니다.
4. AI 질문 패널의 뒤로가기 버튼에서 논문별 대화 목록을 열고 새 대화를 만들거나 이전 대화를 선택합니다.

AI 요청 시 질문에 필요한 논문 텍스트와 선택한 이미지 또는 첨부 PDF가 지정한 AI 제공 서비스로 전송됩니다. 논문, 메모, 번역 캐시, 대화 이력은 로컬에 저장됩니다. 인증 정보는 운영체제의 보안 저장소를 이용해 암호화합니다.

## 앱 빌드 및 설치

개발 환경에서는 다음 명령으로 TypeScript 검사와 Electron 프로덕션 빌드를 실행합니다.

```sh
pnpm build
```

빌드된 코드는 `out/`에 생성됩니다. 설치 파일까지 만들려면 운영체제에 맞는 패키징 명령을 실행하세요.

### macOS

Mac의 터미널에서 실행합니다.

```sh
pnpm install --frozen-lockfile
pnpm package:mac
```

`release/`에 DMG 설치 이미지가 생성됩니다. Apple Silicon Mac에서 생성되는 파일 예시는 다음과 같습니다.

```text
release/StarLight-0.1.0-arm64.dmg
```

DMG를 열고 `StarLight.app`을 Applications(응용 프로그램) 폴더로 옮기면 독립 앱으로 실행할 수 있습니다.

특정 CPU 아키텍처로 빌드하려면 다음 명령을 사용할 수 있습니다.

```sh
pnpm build
pnpm exec electron-builder --mac --arm64
# Intel Mac용
pnpm exec electron-builder --mac --x64
```

Apple 개발자 서명 없이 로컬 테스트용 DMG를 생성하는 명령입니다.

```sh
CSC_IDENTITY_AUTO_DISCOVERY=false pnpm package:mac
```

외부 배포용 macOS 설치 파일에는 Apple Developer ID 서명과 공증 절차를 구성해야 합니다.

### Windows

Windows PowerShell에서 프로젝트 폴더를 열고 실행합니다.

```powershell
pnpm install --frozen-lockfile
pnpm package:win
```

`release/`에 NSIS 기반 Windows 설치 파일(`.exe`)이 생성됩니다. 설치 파일을 실행하고 설치 마법사를 따라 설치하면 시작 메뉴에서 StarLight를 실행할 수 있습니다.

64비트 Intel/AMD Windows용 설치 파일을 명시적으로 생성하려면 다음 명령을 사용하세요.

```powershell
pnpm build
pnpm exec electron-builder --win --x64
```

외부 배포용 Windows 설치 파일에는 코드 서명을 구성하는 것이 좋습니다.

설치된 앱은 Electron 런타임을 포함하므로 일반 사용자는 Node.js, pnpm, Docker 또는 개발 서버를 따로 설치하거나 실행할 필요가 없습니다. AI 호출에는 인터넷 연결과 사용 가능한 AI 계정이 필요합니다.

## GitHub Releases 자동 업데이트

설치된 Windows·macOS 앱은 실행 10초 후와 6시간마다 공개 저장소 `daemon1030/starlight-reader`의 정식 Releases를 확인합니다. 새 버전은 백그라운드에서 다운로드하며, 준비가 끝나면 화면 하단에 **재시작하고 업데이트** 버튼을 표시합니다. 환경 설정의 **앱 업데이트**에서 현재 버전과 다운로드 상태를 확인하거나 수동으로 확인할 수 있습니다. 재시작 확인창에서 승인해야 설치하며, 일반 종료 시에는 자동 설치하지 않습니다. 진행 중인 번역·AI 답변을 마친 뒤 재시작하세요.

개발 모드에서는 업데이트 확인과 설치를 실행하지 않습니다. 논문·메모·설정은 기존 사용자 데이터 경로에 보관합니다. 자동 업데이트 기능이 없는 기존 앱은 이 기능이 포함된 설치 파일을 한 번 직접 설치해야 합니다.

### 명령어 하나로 배포

수정한 코드를 먼저 커밋한 뒤 프로젝트 폴더에서 실행합니다.

```powershell
pnpm release
```

기본적으로 마지막 버전 번호를 하나 올립니다(예: `0.1.1` → `0.1.2`). 다음 작업을 순서대로 자동 실행하고 **정식 최신 릴리즈까지 게시**합니다.

1. 커밋 상태, 배포 저장소, GitHub 쓰기 권한과 기존 버전 확인
2. `package.json` 버전 증가
3. 전체 단위 테스트, TypeScript 검사, 프로덕션 빌드와 전체 Electron UI 테스트(실패 시 한 번 재시도)
4. 설치 파일 생성과 업데이트 메타데이터·체크섬·blockmap 검증
5. 버전 변경 커밋과 `v버전` 태그 생성, 현재 브랜치와 태그를 `origin`에 push
6. GitHub Releases 초안 생성, 파일 업로드와 서버 측 체크섬 확인
7. 정식 최신 릴리즈로 게시해 앱 자동 업데이트 제공

Windows에서는 x64 NSIS 설치 파일을 만듭니다. Mac에서는 ARM64·Intel DMG/ZIP을 만들며, 코드 서명과 공증 환경을 먼저 설정해야 합니다. 해당 PC의 운영체제용 파일을 배포하므로, 이번 명령은 양쪽 운영체제의 파일을 하나의 릴리즈로 합치지는 않습니다. 양쪽을 같은 버전으로 배포하려면 아래의 수동 초안 배포 방식을 사용하세요.

처음 한 번 GitHub 인증이 필요합니다. 이미 로그인한 Git 자격 증명을 자동으로 사용하며, `GH_TOKEN`/`GITHUB_TOKEN`, `gh auth login`도 지원합니다. 토큰은 저장소의 Contents 읽기·쓰기 권한이 필요하며 파일이나 앱에 저장하지 않습니다. 현재 브랜치를 `origin`으로 push할 수 있는 Git 인증도 준비되어 있어야 합니다. 브랜치 보호 규칙으로 직접 push가 금지된 브랜치에서는 배포 가능한 브랜치를 사용하세요. 인증을 준비한 뒤에는 배포 때마다 별도 확인창을 띄우지 않습니다.

```powershell
pnpm release minor       # 예: 0.1.2 → 0.2.0
pnpm release major       # 예: 0.2.0 → 1.0.0
pnpm release 0.3.1       # 버전 직접 지정
pnpm release --dry-run   # 실행 계획 확인, 파일·버전·GitHub 변경 없음
pnpm release --draft     # 검증과 업로드까지 실행하고 초안으로 유지
pnpm release --resume    # 중단된 push·업로드·게시 재개
```

커밋하지 않은 변경이 있으면 배포 전에 중단합니다. 테스트나 빌드가 실패하면 버전을 원래대로 되돌리고 게시하지 않습니다. 커밋·push·업로드 단계에서 실패하면 `.tools/release-state.json`에 진행 상태를 보관합니다. 원인을 해결한 뒤 같은 브랜치·커밋·운영체제에서 `pnpm release --resume`을 실행하면 기존 버전과 검증된 빌드로 이어서 진행합니다. 재개할 때는 소스를 수정하지 마세요. 업로드 파일이 다르거나 검증이 실패하면 릴리즈를 게시하지 않습니다.

빌드 결과와 배포 기록은 `release/automated-v버전-*/`에 저장됩니다. 프로세스가 강제로 종료되어 `.tools/release.lock`이 남았다면 실행 중인 배포가 없는지 확인한 뒤 그 잠금 파일만 제거하고 재개하세요.

### 수동 초안 배포 (Actions 없이 PC에서 실행)

1. `package.json`의 `version`을 기존 배포보다 높은 정식 버전으로 변경합니다(예: `0.1.0` → `0.1.1`).
2. `pnpm test`와 `pnpm build`를 실행합니다.
3. GitHub에서 이 저장소의 Contents 읽기·쓰기 권한을 가진 배포용 토큰을 발급하고, 배포할 터미널에만 `GH_TOKEN` 환경변수로 설정합니다. 토큰을 소스 코드나 앱 설정에 넣지 마세요. 사용자 앱은 토큰 없이 공개 Releases를 읽습니다.
4. Windows PC에서 `pnpm release:win`을 실행합니다. macOS는 Mac에서 서명·공증 환경을 설정한 뒤 `pnpm release:mac`을 실행합니다. macOS 자동 업데이트에는 Developer ID 서명이 필수이며, DMG와 함께 ZIP 파일도 필요합니다.
5. [GitHub Releases](https://github.com/daemon1030/starlight-reader/releases)에서 생성된 초안 릴리즈를 열어 파일을 확인합니다. 양쪽 OS를 배포한다면 같은 버전의 초안에 양쪽 빌드가 모두 업로드된 뒤 게시합니다.
6. Windows는 `.exe`, `.exe.blockmap`, `latest.yml`, macOS는 아키텍처별 `.dmg`, `.zip`과 생성된 `.blockmap`, `latest-mac.yml`을 확인하고 초안을 **정식 릴리즈**로 게시합니다. 초안과 사전 릴리즈는 앱에 제공하지 않습니다.
7. 이전 버전의 설치된 앱에서 **업데이트 확인 → 다운로드 완료 → 재시작 → 버전 변경**을 확인합니다. 사용자 데이터와 로그인 상태가 유지되는지도 확인합니다.

배포 명령은 기본적으로 **초안**을 만들기 때문에 빌드 직후 사용자에게 배포되지 않습니다. `release/`에는 이전 빌드가 남을 수 있으므로 수동 업로드 시에는 이번 버전에서 생성된 파일만 선택하세요. 설치 파일만 올리고 `latest*.yml`을 빠뜨리면 자동 업데이트가 작동하지 않습니다. `pnpm package:win`과 `pnpm package:mac`은 업로드 없이 로컬 설치 파일만 생성하므로, 이를 Releases에 직접 첨부해도 됩니다. 실제 배포에는 플랫폼별 코드 서명 설정을 적용하고 서명 검증을 유지하세요.

## 데이터 저장

일반 PDF는 로컬에서 추출한 **본문을 곧바로 번역**하고, 표·이미지·독립 수식은 해당 영역만 잘라 별도로 분석합니다. 본문 요청은 이미지 렌더링이나 분석을 기다리지 않습니다. 본문과 각 영역의 결과를 완성되는 대로 표시·저장하며, 한 영역이 실패해도 완료된 본문은 유지합니다. 이미지 준비에는 30초, 각 AI 요청에는 인증·응답 수신을 포함해 3분 제한을 적용하고 경과 시간을 표시합니다.

본문 번역은 기본 3페이지를 동시에 처리하며, 환경 설정에서 1 이상의 정수를 직접 입력해 조절할 수 있습니다. 4페이지 상한은 없습니다. 표·스캔은 별도 대기열에서 최대 2개씩 처리하므로 앞 페이지의 분석이 늦어도 다음 페이지 본문을 시작할 수 있습니다. 전체 다시 번역은 상단의 회전 화살표에서 시작하고 번역 중지 버튼으로 멈출 수 있습니다.

본문 요청에는 문단·앞뒤 페이지 문맥과 사용자 용어 사전을 전달합니다. 기존에 저장된 논문 용어 사전이 있으면 재사용하지만, 새 사전 생성을 기다리지는 않습니다. 본문과 그림 밖의 캡션은 번역하며, 그림 내부의 라벨·범례·축 이름·주석은 번역하지 않습니다. 그림 영역은 별도 OCR 요청도 보내지 않고, 이전에 저장한 그림 내부 번역도 숨깁니다. 표의 문자 항목 번역은 유지합니다. 독립 수식은 원본 모양 그대로 표시하고 LaTeX 복사 버튼을 제공합니다. 원본 그림은 번역 영역에 다시 복사하지 않고, 축 눈금·데이터 수치·단독 단위·모델 식별자를 별도 목록으로 만들지 않습니다. 본문이나 의미 있는 설명 문장에 포함된 숫자·모델 이름은 보존합니다. 텍스트가 없는 스캔 페이지에는 전체 영역 OCR을 적용하되 그림 내부 텍스트를 제외하도록 요청합니다. 영역 구분은 PDF의 텍스트 좌표와 그래픽 정보에 기반하므로 특이한 레이아웃은 추가 조정이 필요할 수 있습니다. 원본 표·그림·수식은 왼쪽 PDF에서 확인할 수 있습니다.

StarLight는 SQLite에 논문 정보, 페이지 분석, 번역 캐시, 메모와 AI 대화 세션을 관리합니다. 개발 데이터와 설치된 앱 데이터는 분리되어 있습니다. 기존 Folio 개발판과의 호환성을 위해 앱의 내부 데이터 디렉터리 이름을 유지합니다.

번역 대상은 본문 설명·제목·필요한 캡션을 중심으로 합니다. 저자·소속·연락처·참고문헌·식별자와 단순 응답 표시는 원문으로 유지하며, 수식의 내용은 번역하지 않고 표시합니다. 번호가 있는 수식은 독립된 수식 블록으로 렌더링합니다. 이 표시 보정은 저장된 결과에도 재번역 없이 적용됩니다.

문장 동기화를 켜면 원문과 번역의 같은 문장을 함께 강조하며, 클릭하면 대응 문장으로 이동합니다. PDF 텍스트와 문장별 좌표를 연결하므로 한 문장 선택에 문단 전체가 강조되지 않습니다. 번역 위에 마우스를 올리면 원문 문장도 툴팁으로 확인할 수 있습니다. 이 연결은 로컬에서 계산하며 재번역이 필요하지 않습니다.

| 환경         | 기본 데이터 경로                           |
| ------------ | ------------------------------------------ |
| `./dev.sh`   | 프로젝트의 `.folio-dev/`                   |
| macOS 개발   | `~/Library/Application Support/Folio Dev/` |
| macOS 설치   | `~/Library/Application Support/Folio/`     |
| Windows 개발 | `%APPDATA%\Folio Dev\`                     |
| Windows 설치 | `%APPDATA%\Folio\`                         |

로컬 데이터 디렉터리와 인증 정보, 빌드 결과는 Git 저장소에서 제외됩니다.

## 테스트

```sh
pnpm test
pnpm build
pnpm test:e2e
```

종단간 테스트는 데모 모드와 임시 라이브러리를 사용해 PDF 읽기, 번역 표시, 질문, 대화 세션 전환, 저장 및 복원 같은 실제 앱 동작을 확인합니다. 공개 PDF 파일을 사용하려면 macOS에서 다음과 같이 실행할 수 있습니다.

```sh
FOLIO_REAL_PDF=/path/to/article.pdf pnpm test:e2e
```

Windows PowerShell에서는 다음과 같이 실행합니다.

```powershell
$env:FOLIO_REAL_PDF = "C:\path\to\article.pdf"
pnpm test:e2e
Remove-Item Env:FOLIO_REAL_PDF
```

## 검증 현황

- Windows x64 설치 앱의 GitHub Releases 실제 자동 업데이트(0.1.0 → 0.1.1), 자동 재실행과 설정·논문·PDF·메모·대화 유지 검증: [검증 기록](docs/auto-update-verification.md)

- macOS Apple Silicon에서 개발 실행 및 Electron 프로덕션 빌드 검증
- 단위 테스트 56개와 Electron 종단간 테스트 11개 통과
- Windows 개발 환경에서 19페이지 실제 논문 번역·저장, 문장별 양방향 매핑, 표·번호 수식 표시와 3페이지 병렬 처리 검증
- 합성 논문 문장과 테스트 이미지·PDF로 실제 ChatGPT 구독 모델의 한국어 번역, 논문 기반 답변, 멀티턴 질문, 이미지 및 PDF 첨부 질문 검증
- 기존 Folio 인증 저장소에서 연결한 구독 계정의 StarLight 전환 후 연결 복원 검증
- macOS ARM64용 DMG 설치 이미지 생성 및 마운트 검증, 패키징된 StarLight.app 실행·PDF 렌더링·질의응답 화면 검증
- Windows x64 NSIS 설치·실행과 GitHub Releases를 통한 실제 자동 업데이트 검증 완료
