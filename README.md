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

## 데이터 저장

번역은 기본 3페이지를 동시에 처리하며, 환경 설정에서 1~4페이지로 조절할 수 있습니다. 각 페이지의 진행 상황과 결과를 독립적으로 표시·저장합니다. 전체 다시 번역은 상단의 회전 화살표에서 시작하고 번역 중지 버튼으로 멈출 수 있습니다.

실제 AI 번역은 논문 문맥으로 용어 사전을 만들고, 페이지 이미지를 이용해 말풍선·표·수식을 구분한 뒤 번역합니다. 본문은 문단 전체를 문맥으로 전달하면서 문장별 결과를 도착하는 대로 표시합니다. 말풍선·표·수식·캡션은 각각 한 블록으로 유지합니다. 용어 사전 생성과 페이지 분석은 겹쳐 실행하며 결과를 저장해 재사용합니다. 첫 분석에는 추가 모델 요청이 필요합니다. 본문은 한국어로 옮기고, 주요 용어는 첫 등장에 원문을 병기하며, 모델·데이터셋 이름과 수식·참고문헌은 보존합니다. 인식이 불확실한 영역은 원본 이미지로 표시합니다. 기존 번역은 유지하며 다시 번역에 성공하면 새 결과를 적용합니다.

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

- macOS Apple Silicon에서 개발 실행 및 Electron 프로덕션 빌드 검증
- 단위 테스트 56개와 Electron 종단간 테스트 11개 통과
- Windows 개발 환경에서 19페이지 실제 논문 번역·저장, 문장별 양방향 매핑, 표·번호 수식 표시와 3페이지 병렬 처리 검증
- 합성 논문 문장과 테스트 이미지·PDF로 실제 ChatGPT 구독 모델의 한국어 번역, 논문 기반 답변, 멀티턴 질문, 이미지 및 PDF 첨부 질문 검증
- 기존 Folio 인증 저장소에서 연결한 구독 계정의 StarLight 전환 후 연결 복원 검증
- macOS ARM64용 DMG 설치 이미지 생성 및 마운트 검증, 패키징된 StarLight.app 실행·PDF 렌더링·질의응답 화면 검증
- Windows는 NSIS 설치 패키징 구성이 포함되어 있으며 Windows 환경에서의 설치 및 최종 실행 검증이 필요합니다.
