# Gmail 연동 가이드

> **상태 (2026-11-27)**: 괄호형 광고 제목 제외와 중복 제목 줄 제거를 운영 Apps Script v1.6.2에 반영해 별도 재조회했습니다. 설명 HTML 이스케이프·줄바꿈을 운영 Logic App에 반영해 재조회했고, 비광고 테스트 메일로 Gmail → 새 Issue #927 → Teams 카드 표시까지 확인했습니다. 별도 `(광고)` 실메일 1건은 처리 완료 레이블로 이동했고, 정확히 같은 제목의 Issue는 0건이며 Logic App 신규 실행은 없었습니다. Teams 카드 부재는 화면에서 직접 확인하지 않았습니다. 자세한 내용은 [운영 반영 기록](PRODUCTION-ROLLOUT.md)을 참조하세요.

---

## 📊 현재 운영 구성

| 항목 | 값 |
|------|-----|
| **연동 방식** | Google Apps Script (5분 폴링) |
| **Apps Script 프로젝트** | Email2ADO-Trigger |
| **Gmail 필터** | `Microsoft OR MVP` 키워드 |
| **Gmail 레이블** | Email2ADO → Email2ADO/Processed |
| **HTTP Trigger** | HTTP_Trigger |
| **Logic App** | email2ado-logic-prod |
| **운영 워크플로** | Email2ADO-HTTP-Final-20261121 (이전 Email2ADO-HTTP와 중간 교체본은 비활성화) |
| **운영 스크립트 버전** | v1.6.2 (기존 안전장치 유지, `(광고)` 제목 제외, 본문 첫 줄이 제목과 일치하면 제거; 저장·재조회 확인) |
| **제외 도메인** | linkedin.com, e.linkedin.com, linkedin.mktgcenter.com |
| **제외 발신자** | no-reply@appmail.pluralsight.com, MSSecurity-noreply@microsoft.com, pgievent@microsoft.com, no-reply@cncf.io, replyto@email.microsoft.com, email@email.microsoft.com, no-reply@linuxfoundation.org, noreply@microsoft.com, m365dev@microsoft.com |
| **제외 제목 키워드** | `[광고]`, `(광고)`, Your weekly PIM digest, CONGRATULATIONS (`(광고)` 운영 실메일 1건 제외 동작 확인) |
| **중복 방지** | Gmail 메시지 ID 기반 (7일 보관) |

> Gmail에 메일이 도착한 사실만으로 Work Item/Teams 알림의 성공이 보장되지는 않습니다. 최신 코드 배포 여부, 5분 트리거 실행 상태, Logic App 실행 결과를 확인해야 합니다.

운영 Logic App은 본문을 HTML 특수문자 이스케이프 후 줄바꿈을 `<br/>`로 표시합니다. 입력은 `getPlainBody()`에서 가져오므로 **메일에 삽입된 이미지는 Issue에 표시되지 않습니다**. Issue #927의 설명과 사용자가 제공한 Teams 카드 화면에서 줄바꿈과 HTML 태그의 문자 표시를 확인했습니다. 기존 Issue의 설명은 자동 변경되지 않습니다. 운영에 로컬 JSON 전체를 덮어쓰지 마세요. 적용 및 검증 내역은 [운영 반영 기록](PRODUCTION-ROLLOUT.md)을 참조하세요.

## 메일을 빠르게 확인하는 사용자 흐름

### 실제 자동화 흐름

1. Gmail에 메일이 도착하면 Gmail 필터가 `Microsoft OR MVP` 조건에 맞는 메일에 `Email2ADO` 라벨을 붙입니다.
2. Apps Script의 `processNewEmails` 시간 기반 트리거가 **5분 간격**으로 라벨 메일을 확인합니다. 한 번에 최대 10개 대화를 처리합니다.
3. 제외 조건에 해당하지 않는 메일은 HTTP Trigger를 거쳐 Logic App으로 전달되고, **AI 분석 없이** Azure DevOps Issue 생성 및 Teams 채널 알림을 시도합니다.
4. 전송이 성공하거나 제외 대상으로 정상 건너뛰면 원본 대화의 `Email2ADO` 라벨은 `Email2ADO/Processed`로 바뀝니다. 따라서 이 라벨만으로 Issue 생성을 단정할 수 없습니다. 현재 저장소 코드 기준으로는 읽음 상태를 자동 변경하지 않습니다.
5. 처리 실패가 있으면 `Email2ADO` 라벨을 유지해 다음 트리거 실행에서 재시도합니다. 실행 이력과 Logic App 결과를 확인해야 실제 성공 여부를 알 수 있습니다.

**즉시성 한계:** Gmail 수신부터 Apps Script가 확인하기까지 최대 약 5분의 대기 시간이 있으며, Google 트리거 지연·처리 시간·오류에 따라 더 늦어질 수 있습니다. 이 흐름은 실시간 푸시가 아닙니다.

### 사용자가 메일 원문을 바로 확인하는 방법

- 가장 확실한 방법은 Gmail 받은편지함에서 새 메일을 확인하는 것입니다. 필터가 받은편지함 건너뛰기(보관)를 설정했다면 `label:Email2ADO` 또는 `label:Email2ADO/Processed`로 검색합니다.
- Gmail 모바일 앱에서 **설정 → 계정 → 알림 → 모든 새 메일**을 켜면 자동화와 별개로 Gmail 수신 알림을 받을 수 있습니다.
- 라벨별 알림을 쓰려면 Gmail 앱의 **설정 → 계정 → 라벨 관리 → Email2ADO**에서 메일 동기화를 켜고 라벨 알림을 설정합니다. 기기의 Gmail 알림 권한과 백그라운드 동기화도 허용해야 합니다.
- PC에서는 Gmail **설정 → 모든 설정 보기 → 일반 → 데스크톱 알림**을 켜고 브라우저 알림 권한을 허용할 수 있습니다.
- Teams 알림은 Logic App 처리가 성공한 경우에만 기대할 수 있습니다. Gmail 수신 알림을 대체하는 보장된 실시간 경보로 간주하지 마세요.

### 매일 확인할 곳

| 확인 목적 | 위치 |
|---|---|
| 원문 메일 | Gmail 받은편지함 또는 `label:Email2ADO` 검색 |
| 자동 처리된 메일 | `label:Email2ADO/Processed` 검색 |
| 실패/재시도 대기 메일 | `label:Email2ADO`가 계속 남아 있는지 확인 |
| Apps Script 트리거 오류 | Apps Script 프로젝트 → **실행** → `processNewEmails` 실행 기록 |
| Work Item/Teams 단계 결과 | Azure Portal의 Logic App `Email2ADO-HTTP-Final-20261121` 실행 기록 및 Teams 알림 채널 |

새 메일을 중요 업무 메일로 취급해야 한다면 Gmail 필터를 발신자·제목 기준으로 더 좁히고, Gmail의 별도 중요 라벨/알림을 설정하세요. 현재 `Microsoft OR MVP` 조건은 폭넓은 키워드 필터이며, 모든 중요 메일을 포착하거나 광고를 완벽하게 제외하지 않습니다.

---

## 📋 목차

1. [아키텍처](#1-아키텍처)
2. [V1 커넥터 제한사항](#2-v1-커넥터-제한사항)
3. [현재 해결책: Google Apps Script](#3-현재-해결책-google-apps-script)
4. [Gmail 필터 설정](#4-gmail-필터-설정)
5. [LinkedIn 도메인 제외 필터 (v1.2.0)](#5-linkedin-도메인-제외-필터-v120)
6. [발신자 주소 및 제목 제외 필터 (v1.5.0)](#6-발신자-주소-및-제목-제외-필터-v150)
7. [필드 매핑 참조](#7-필드-매핑-참조)
8. [대안 옵션](#8-대안-옵션)
9. [문제 해결](#9-문제-해결)

---

## 1. 아키텍처

### 현재 운영 아키텍처 (2026-11-21)

```
┌─────────────┐     ┌──────────────────────┐     ┌────────────────────┐
│   Gmail     │     │  Gmail Filter        │     │  Google Apps       │
│   Inbox     │────▶│  (Microsoft OR MVP)  │────▶│  Script            │
│             │     │  → Email2ADO 레이블   │     │  (5분 폴링)        │
└─────────────┘     └──────────────────────┘     └─────────┬──────────┘
                                                           │
                                                    HTTP POST
                                                           │
┌──────────────────────────────────────────────────────────▼──────────┐
│             Email2ADO-HTTP-Final-20261121 (Logic App Standard)     │
├─────────────────────────────────────────────────────────────────────┤
│  HTTP_Trigger → 중복체크 → ADO Issue(MSI) → Teams → 완료 기록     │
└─────────────────────────────────────────────────────────────────────┘
```

### 왜 이 아키텍처인가?

| 항목 | Email2ADO-Gmail (사용 불가) | Email2ADO-HTTP-Final-20261121 (현재 사용) |
|------|---------------------------|---------------------------|
| 트리거 | Gmail V1 커넥터 | HTTP Trigger + Apps Script |
| 상태 | ❌ Unhealthy | ✅ Healthy |
| 폴링 | V1 제한으로 불가 | Apps Script 5분 간격 |
| 인증 | Easy Auth 필요 | SAS 서명 (익명 허용) |

---

## 2. V1 커넥터 제한사항

### 문제점

Logic App **Standard**에서 Gmail V1 커넥터는 다음 제한이 있습니다:

```
❌ connectionRuntimeUrl 미지원
❌ ApiConnectionNotification 트리거 불가
❌ 실제 폴링 수행 안 함
```

### 증상

```powershell
# 워크플로우 상태 확인 시 Unhealthy
az rest --method GET \
  --uri ".../workflows/Email2ADO-Gmail?api-version=2023-01-01" \
  | ConvertFrom-Json | Select-Object -ExpandProperty properties | Select-Object health
# 결과: { "state": "Unhealthy" }
```

### 근본 원인

- Logic App **Consumption**에서는 V1 Gmail 커넥터 정상 동작
- Logic App **Standard**에서는 V2 커넥터만 완전 지원
- Gmail은 V2 커넥터 미제공 (2026년 1월 기준)

---

## 3. 현재 해결책: Google Apps Script

### 3.1 사전 요구사항

- Google 계정 (Gmail 접근 권한)
- Logic App HTTP Trigger URL (Azure Portal에서 확인)

### 3.2 Apps Script 설정

1. **[script.google.com](https://script.google.com)** 접속

2. **새 프로젝트 생성**: `Email2ADO-Trigger`

3. **코드 붙여넣기**: `scripts/gmail-trigger.gs` 전체 복사

4. **저장** (Ctrl+S)

### 3.3 🔐 Webhook URL 설정 (필수)

코드에 URL이 하드코딩되어 있지 않으므로, Script Properties에 설정해야 합니다.

#### 방법 1: Script Properties에서 직접 설정 (권장)

1. 좌측 메뉴 ⚙️ **프로젝트 설정** 클릭
2. 아래로 스크롤 → **스크립트 속성** 섹션
3. **스크립트 속성 추가** 클릭:
   ```
   속성: WEBHOOK_URL
   값:   (Azure Portal에서 복사한 Logic App Workflow URL)
   ```
4. **저장**

#### 방법 2: 코드로 1회성 설정

Apps Script 에디터에서 아래 코드를 임시 추가 후 실행:

```javascript
function setUrlOnce() {
  PropertiesService.getScriptProperties().setProperty(
    'WEBHOOK_URL', 
    'YOUR_LOGIC_APP_WORKFLOW_URL_HERE'
  );
  Logger.log('✅ URL 설정 완료');
}
```

실행 후 해당 코드는 **반드시 삭제** (보안)

#### URL 설정 확인

`checkWebhookUrl` 함수 실행 → View > Logs에서 확인:
```
✅ Webhook URL 설정됨 (값은 출력하지 않음)
```

### 3.4 트리거 설정

1. 좌측 **⏰ 트리거** 클릭
2. **"+ 트리거 추가"** 클릭
3. 설정:
   - 실행할 함수: `processNewEmails`
   - 이벤트 소스: `시간 기반`
   - 유형: `분 단위 타이머`
   - 간격: `5분마다`
4. **저장**

### 3.5 권한 승인

첫 실행 시 Google 권한 요청:

1. "권한 검토" 클릭
2. Google 계정 선택
3. "고급" > "Email2ADO-Trigger(으)로 이동(안전하지 않음)" 클릭
4. "허용" 클릭

> ⚠️ 본인 계정으로 만든 스크립트이므로 안전합니다.

### 3.6 HTTP Trigger URL 확인

Azure Portal에서 URL 확인:

1. **Azure Portal** > **Logic App** (`email2ado-logic-prod`)
2. **Workflows** > **Email2ADO-HTTP-Final-20261121** > **Overview**
3. **Workflow URL** 복사

URL 형식:
```
https://<logic-app-host>/api/<final-workflow>/triggers/HTTP_Trigger/invoke?...&sig=<REDACTED>
```

> ⚠️ **보안**: SAS 서명(`sig=...`)은 절대 코드나 문서에 노출하지 마세요. Script Properties에만 저장합니다.

---

## 4. Gmail 필터 설정

자동으로 `Email2ADO` 레이블을 적용하려면 Gmail 필터를 설정합니다.

### 4.1 필터 생성

1. **Gmail** > ⚙️ **설정** > **모든 설정 보기**
2. **"필터 및 차단된 주소"** 탭
3. **"새 필터 만들기"** 클릭

### 4.2 현재 필터 조건

```
포함하는 단어: Microsoft OR MVP
```

> 💡 `OR`는 **대문자**로 입력

### 4.3 동작 설정

- ✅ **라벨 적용**: `Email2ADO`
- ✅ **일치하는 대화에도 필터 적용** (선택)

### 4.4 추가 필터 예시

| 목적 | 필터 조건 |
|------|----------|
| 특정 발신자 | `from:@microsoft.com` |
| 제목 키워드 | `subject:(Azure OR MVP)` |
| 복합 조건 | `from:@microsoft.com subject:MVP` |

---

## 5. LinkedIn 도메인 제외 필터 (v1.2.0)

> **적용일**: 2026-02-07 | **스크립트 버전**: v1.2.0

LinkedIn에서 발송되는 알림 메일(초대, 뉴스레터 등)이 Work Item으로 생성되는 것을 방지하기 위해 도메인 기반 제외 필터가 추가되었습니다.

### 5.1 제외 대상 도메인

| 도메인 | 발송 유형 |
|--------|----------|
| linkedin.com | 일반 알림 |
| e.linkedin.com | 이메일 마케팅/뉴스레터 |
| linkedin.mktgcenter.com | 마케팅 센터 |

### 5.2 Google Apps Script 업데이트 절차

> ⚠️ Google Apps Script는 Google 클라우드에서 실행되므로, Git 소스 수정만으로는 반영되지 않습니다.  
> 아래 절차에 따라 **수동으로 1회 업데이트**해야 합니다.

#### Step 1: 최신 스크립트 소스 열기

`
GitHub: https://github.com/zer0big/gmail-aoai-taskman-automation
파일:   scripts/gmail-trigger.gs
`

1. 위 GitHub 저장소에서 scripts/gmail-trigger.gs 파일을 열고
2. **"Raw" 버튼** 클릭 → 전체 내용 복사 (Ctrl+A → Ctrl+C)

#### Step 2: Google Apps Script 편집기 접속

1. 브라우저에서 **[script.google.com](https://script.google.com)** 접속
2. Google 계정으로 로그인
3. 기존 프로젝트 **"Email2ADO-Trigger"** 클릭하여 열기

#### Step 3: 코드 교체

1. 편집기에서 기존 코드 **전체 선택** (Ctrl+A)
2. **붙여넣기** (Ctrl+V) — Step 1에서 복사한 새 코드로 교체
3. **저장** (Ctrl+S)

> 💡 기존 코드를 전체 교체하는 방식이므로, 이전에 추가한 개인 수정사항이 있다면 미리 백업하세요.

#### Step 4: 정상 동작 확인

1. 편집기 상단의 **함수 선택 드롭다운**에서 processNewEmails 선택
2. **▶ 실행** 버튼 클릭
3. **View > Logs** 확인:
   - LinkedIn 메일이 있는 경우:
     `
     ⏭️ 제외 도메인 건너뛰: Your network update (from: "LinkedIn" <messages-noreply@linkedin.com>)
     `
   - LinkedIn 메일이 없는 경우: 기존과 동일하게 정상 처리

#### Step 5: 트리거 확인 (변경 불필요)

기존 5분 간격 트리거가 그대로 동작합니다. 별도의 트리거 재설정은 필요 없습니다.

1. 좌측 **⏰ 트리거** 메뉴 클릭
2. processNewEmails 트리거가 존재하는지 확인
3. 상태가 **"사용 설정됨"**인지 확인

### 5.3 제외 도메인 추가/변경 방법

향후 다른 도메인도 제외하려면 EXCLUDED_DOMAINS 배열에 항목만 추가하면 됩니다:

`javascript
const EXCLUDED_DOMAINS = [
  "linkedin.com",
  "e.linkedin.com",
  "linkedin.mktgcenter.com",
  "noreply.example.com"     // ← 새 도메인 추가
];
`

변경 후 반드시:
1. Git 저장소에 커밋/푸시
2. Google Apps Script 편집기에서 코드 교체 (위 Step 1~4 반복)

### 5.4 동작 원리

`
┌─────────────┐     ┌──────────────────────┐     ┌─────────────────────┐
│   Gmail     │     │  Apps Script         │     │  Logic App          │
│   Inbox     │────▶│  processNewEmails()  │────▶│  Email2ADO-HTTP     │
│             │     │                      │     │                     │
│ ✉ Azure 메일│     │  ✅ → sendToLogicApp │     │  → AI 분석          │
│ ✉ MVP 메일  │     │  ✅ → sendToLogicApp │     │  → Work Item 생성   │
│ ✉ LinkedIn  │     │  ❌ → SKIP (제외됨)  │     │                     │
└─────────────┘     └──────────────────────┘     └─────────────────────┘
`

---

## 6. 발신자 주소 및 제목 제외 필터 (v1.5.0)

> **적용일**: 2026-02-22 | **스크립트 버전**: v1.5.0

특정 발신자 주소에서 보내는 자동 알림 메일과 제목에 특정 키워드가 포함된 메일이 Work Item으로 생성되는 것을 방지하기 위해 발신자 주소 및 제목 키워드 기반 제외 필터가 추가되었습니다.

> 필터 동작 원리, 제외 목록 전체 현황, 변경 절차는 **[EXCLUSION-LIST.md](EXCLUSION-LIST.md)** 를 참조하세요.

### 6.1 제외 대상 발신자

| 발신자 주소 | 발송 유형 |
|------------|----------|
| `no-reply@appmail.pluralsight.com` | Pluralsight 학습 플랫폼 알림 |
| `MSSecurity-noreply@microsoft.com` | Microsoft Security 자동 알림 |
| `pgievent@microsoft.com` | Microsoft PGI 이벤트 알림 |
| `no-reply@cncf.io` | CNCF 뉴스레터/알림 |
| `replyto@email.microsoft.com` | Microsoft 마케팅/이벤트 메일 |
| `email@email.microsoft.com` | Microsoft 자동 발송 메일 |
| `no-reply@linuxfoundation.org` | Linux Foundation 알림 |
| `noreply@microsoft.com` | Microsoft Teams 멘션 알림 |
| `m365dev@microsoft.com` | M365 구독 갱신 알림 |

### 6.2 제외 대상 제목 키워드

| 키워드 | 제외 사유 |
|--------|----------|
| `[광고]` | 광고성 메일이 Work Item으로 생성됨 |
| `Your weekly PIM digest` | PIM digest 알림이 Work Item으로 생성됨 (테넌트 ID 보안 이슈) |
| `CONGRATULATIONS` | 자동 갱신 알림이 Work Item으로 생성됨 |

### 6.3 동작 원리 (중복 방지 + 도메인 + 발신자 + 제목 제외)

```
┌─────────────┐     ┌───────────────────────────┐     ┌─────────────────────┐
│   Gmail     │     │  Apps Script              │     │  Logic App          │
│   Inbox     │────▶│  processNewEmails()       │────▶│  Email2ADO-HTTP     │
│             │     │                           │     │                     │
│ ✉ Azure 메일│     │  ✅ → sendToLogicApp      │     │  → AI 분석          │
│ ✉ MVP 메일  │     │  ✅ → sendToLogicApp      │     │  → Work Item 생성   │
│ ✉ 중복 메일 │     │  ❌ → SKIP (중복 방지)   │     │                     │
│ ✉ LinkedIn  │     │  ❌ → SKIP (도메인 제외)   │     │                     │
│ ✉ Teams멘션 │     │  ❌ → SKIP (발신자 제외)   │     │                     │
│ ✉ PIM digest│     │  ❌ → SKIP (제목 제외)    │     │                     │
└─────────────┘     └───────────────────────────┘     └─────────────────────┘
```

---

## 7. 필드 매핑 참조

### Apps Script → Logic App 페이로드

| 필드 | 설명 | 예시 값 |
|------|------|---------|
| `messageId` | Gmail 메시지 ID (prefix: gmail-) | `gmail-19c125c8cdaf4de9` |
| `subject` | 이메일 제목 | `MVP TEST` |
| `body` | 본문 (최대 5000자) | `안녕하세요...` |
| `from` | 발신자 이메일 | `your-account@gmail.com` |
| `receivedDateTime` | 수신 시간 (ISO 8601) | `2026-01-31T04:43:00Z` |
| `source` | 소스 식별자 | `Gmail-AppsScript` |

### Gmail API 필드 (참조용)

| 데이터 | Gmail API | Apps Script |
|--------|-----------|-------------|
| Message ID | `id` | `message.getId()` |
| 제목 | `payload.headers[Subject]` | `message.getSubject()` |
| 본문 | `payload.body.data` | `message.getPlainBody()` |
| 발신자 | `payload.headers[From]` | `message.getFrom()` |
| 수신 시간 | `internalDate` | `message.getDate()` |

---

## 8. 대안 옵션

### Option B: Power Automate

**장점**: GUI 기반, Microsoft 365 통합

```
Power Automate 흐름:
Gmail 트리거 → HTTP 액션 (Logic App 호출)
```

**설정 복잡도**: 중간

### Option C: Azure Functions

**장점**: Azure 네이티브, 확장성

**단점**: Gmail OAuth2 구현 필요, Refresh Token 관리 복잡

**권장하지 않음** - Apps Script가 더 간단

---

## 9. 문제 해결

### 9.1 Apps Script 권한 오류

**증상**: `Exception: You do not have permission to call UrlFetchApp.fetch`

**해결**:
1. 트리거 삭제 후 재생성
2. `testWebhook` 함수 수동 실행으로 권한 재승인

### 9.2 HTTP 401 Unauthorized

**증상**: Logic App 호출 시 401 오류

**원인**: Easy Auth가 활성화된 경우

**해결**: 
- Easy Auth 비활성화 (현재 상태) 또는
- Service Principal Bearer Token 사용

```powershell
# Easy Auth 상태 확인
az webapp auth show --name email2ado-logic-prod --resource-group rg-zb-taskman --query enabled
# 결과: false (비활성화됨)
```

### 9.3 이메일이 처리되지 않음

**확인 순서**:

1. **Gmail 레이블 확인**: 이메일에 `Email2ADO` 레이블이 있는지
2. **Apps Script 로그 확인**: View > Logs
3. **Table Storage 확인**:
   ```powershell
   az storage entity query --table-name ProcessedEmails \
     --account-name <your-storage-account-name> \
     --query "items[-3:]" -o table
   ```

### 9.4 "처리할 새 이메일 없음" 로그

**원인**: `Email2ADO` 레이블이 있는 이메일이 없음

**해결**: Gmail 필터 설정 또는 수동으로 레이블 적용

---

## 📚 관련 문서

| 문서 | 내용 |
|------|------|
| [ARCHITECTURE.md](ARCHITECTURE.md) | 전체 시스템 아키텍처 |
| [EXCLUSION-LIST.md](EXCLUSION-LIST.md) | 이메일 제외 목록 관리 |
| [TROUBLESHOOTING.md](TROUBLESHOOTING.md) | 전체 문제 해결 가이드 |
| [DEPLOY.md](DEPLOY.md) | Azure 배포 가이드 |

---

## 📝 변경 이력

| 날짜 | 버전 | 변경 내용 |
|------|------|----------|
| 2026-02-22 | v1.5.0 | 발신자 2건 추가 (noreply, m365dev) + 제목 키워드 2건 추가 (PIM digest, CONGRATULATIONS) + 중복 생성 방지 + 제목 대소문자 무시 |
| 2026-02-16 | v1.4.0 | 발신자 4건 추가 (cncf, microsoft email, linuxfoundation) + 제목 키워드 제외 필터 추가 ([광고]) |
| 2026-02-16 | v1.3.0 | 발신자 주소 제외 필터 추가 (pluralsight, MSSecurity, pgievent) |
| 2026-02-07 | v1.2.0 | LinkedIn 도메인 제외 필터 추가 (linkedin.com 외 2개 도메인) |
| 2026-01-31 | v2.4.0 | Gmail 자동 연동 완료, E2E 테스트 성공 |
| 2026-01-31 | - | Easy Auth 비활성화, HTTP_Trigger URL 수정 |
| 2026-01-31 | - | Gmail 필터 설정 (Microsoft OR MVP) |
| 2026-01-31 | - | GMAIL-SETUP.md, GMAIL-FIELD-MAPPING.md 통합 |
