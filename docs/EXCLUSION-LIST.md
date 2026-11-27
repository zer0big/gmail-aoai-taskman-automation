# 📧 이메일 제외 목록 관리 가이드

> **상태**: 운영 Apps Script v1.6.2 저장·재조회 확인 | **최종 업데이트**: 2026-11-27 | **광고 제외 운영 실메일 테스트**: `(광고)` 메일 1건 처리 완료 레이블 이동·동일 제목 Issue 0건·Logic App 신규 실행 없음 확인

---

## 📋 개요

Email2ADO 시스템은 Gmail에서 수신한 이메일을 자동으로 Azure DevOps Work Item으로 생성합니다.  
그러나 모든 이메일이 Work Item으로 생성될 필요는 없으므로, **도메인 기반**, **발신자 주소 기반**, **제목 키워드 기반** 제외 필터와 **중복 생성 방지** 로직을 통해 불필요한 자동 메일을 걸러냅니다.

> 이 문서의 제외 규칙은 **Email2ADO Work Item 자동화를 건너뛰는 규칙**이며 Gmail 스팸함 분류와는 별개입니다. 운영 Apps Script v1.6.2의 제목에 `[광고]` 또는 `(광고)`가 있으면 Work Item으로 보내지 않지만, 그 자체로 Gmail에서 스팸 신고되지는 않습니다. 운영 코드의 저장·재조회와 로컬 회귀 테스트를 확인했습니다. `(광고)` 실메일 1건의 처리 완료 레이블 이동, 정확히 같은 제목의 Issue 0건 및 Logic App 신규 실행 없음도 확인했습니다. 개별 제외 로그나 Teams 화면에서 카드 부재는 직접 확인하지 않았습니다. 상세 기록은 [운영 반영 기록](PRODUCTION-ROLLOUT.md)을 참조하세요.

### 필터링 순서

```
이메일 수신 → Gmail 필터 (Email2ADO 레이블) → Apps Script 처리
                                                    │
                                              ┌─────▼─────┐
                                              │ 제외 체크   │
                                              ├────────────┤
                                              │ 1. 중복    │ → PROCESSED_MESSAGE_IDS
                                              │ 2. 도메인   │ → EXCLUDED_DOMAINS
                                              │ 3. 발신자   │ → EXCLUDED_SENDERS
                                              │ 4. 제목     │ → EXCLUDED_SUBJECT_KEYWORDS
                                              └─────┬──────┘
                                                    │
                                         ┌──────────▼──────────┐
                                         │ 제외 대상?           │
                                         ├──────────┬──────────┤
                                         │ YES      │ NO       │
                                         │ SKIP     │ 처리     │
                                         │ (로그)   │ → Logic  │
                                         │          │   App    │
                                         └──────────┴──────────┘
```

---

## 📑 현재 제외 목록

### 1. 도메인 기반 제외 (`EXCLUDED_DOMAINS`)

해당 도메인에서 발송된 **모든** 이메일을 제외합니다.

| # | 도메인 | 발송 유형 | 추가일 | 추가 사유 |
|---|--------|----------|--------|----------|
| 1 | `linkedin.com` | 일반 알림 (초대, 메시지 등) | 2026-02-07 | LinkedIn 알림이 Work Item으로 생성됨 |
| 2 | `e.linkedin.com` | 이메일 마케팅/뉴스레터 | 2026-02-07 | LinkedIn 뉴스레터가 Work Item으로 생성됨 |
| 3 | `linkedin.mktgcenter.com` | 마케팅 센터 | 2026-02-07 | LinkedIn 마케팅 메일이 Work Item으로 생성됨 |

**스크립트 위치**: `scripts/gmail-trigger.gs` → `EXCLUDED_DOMAINS` 상수

```javascript
const EXCLUDED_DOMAINS = [
  "linkedin.com",
  "e.linkedin.com",
  "linkedin.mktgcenter.com"
];
```

### 2. 발신자 주소 기반 제외 (`EXCLUDED_SENDERS`)

해당 이메일 주소에서 발송된 이메일만 **정확히 일치**하는 경우 제외합니다.

| # | 발신자 주소 | 발송 유형 | 추가일 | 추가 사유 |
|---|------------|----------|--------|----------|
| 1 | `no-reply@appmail.pluralsight.com` | Pluralsight 학습 플랫폼 알림 | 2026-02-16 | 학습 플랫폼 자동 알림이 Work Item으로 생성됨 |
| 2 | `MSSecurity-noreply@microsoft.com` | Microsoft Security 자동 알림 | 2026-02-16 | 보안 알림이 Work Item으로 생성됨 |
| 3 | `pgievent@microsoft.com` | Microsoft PGI 이벤트 알림 | 2026-02-16 | 이벤트 초대/알림이 Work Item으로 생성됨 |
| 4 | `no-reply@cncf.io` | CNCF 뉴스레터/알림 | 2026-02-16 | CNCF 자동 알림이 Work Item으로 생성됨 |
| 5 | `replyto@email.microsoft.com` | Microsoft 마케팅/이벤트 메일 | 2026-02-16 | Microsoft 마케팅 메일이 Work Item으로 생성됨 |
| 6 | `email@email.microsoft.com` | Microsoft 자동 발송 메일 | 2026-02-16 | Microsoft 자동 메일이 Work Item으로 생성됨 |
| 7 | `no-reply@linuxfoundation.org` | Linux Foundation 알림 | 2026-02-16 | Linux Foundation 알림이 Work Item으로 생성됨 |
| 8 | `noreply@microsoft.com` | Microsoft Teams 멘션 알림 | 2026-02-22 | Teams 멘션 알림이 Work Item으로 생성됨 |
| 9 | `m365dev@microsoft.com` | M365 구독 갱신 알림 | 2026-02-22 | M365 구독 갱신 알림이 Work Item으로 생성됨 |

**스크립트 위치**: `scripts/gmail-trigger.gs` → `EXCLUDED_SENDERS` 상수

```javascript
const EXCLUDED_SENDERS = [
  "no-reply@appmail.pluralsight.com",
  "mssecurity-noreply@microsoft.com",
  "pgievent@microsoft.com",
  "no-reply@cncf.io",
  "replyto@email.microsoft.com",
  "email@email.microsoft.com",
  "no-reply@linuxfoundation.org",
  "noreply@microsoft.com",
  "m365dev@microsoft.com"
];
```

> 💡 **비교 방식**: 대소문자 무시 (lowercase 비교). `MSSecurity-noreply@microsoft.com`도 정상 매칭됩니다.

### 3. 제목 키워드 기반 제외 (`EXCLUDED_SUBJECT_KEYWORDS`)

이메일 제목에 해당 키워드가 **포함**된 경우 제외합니다.

| # | 키워드 | 제외 사유 | 추가일 |
|---|--------|----------|--------|
| 1 | `[광고]` | 광고성 메일이 Work Item으로 생성됨 | 2026-02-16 |
| 2 | `(광고)` | 실제 수신 메일의 괄호형 광고 표기가 기존 `[광고]` 필터를 통과함 | 2026-11-26 |
| 3 | `Your weekly PIM digest` | PIM digest 알림이 Work Item으로 생성됨 (테넌트 ID 노출 보안 이슈) | 2026-02-22 |
| 4 | `CONGRATULATIONS` | 자동 갱신 알림이 Work Item으로 생성됨 | 2026-02-22 |

**스크립트 위치**: `scripts/gmail-trigger.gs` → `EXCLUDED_SUBJECT_KEYWORDS` 상수

```javascript
const EXCLUDED_SUBJECT_KEYWORDS = [
  "[광고]",
  "(광고)",
  "Your weekly PIM digest",
  "CONGRATULATIONS"
];
```

> 💡 **비교 방식**: `String.includes()` (대소문자 무시) — 제목 문자열에 키워드가 포함되면 제외됩니다.

### 4. 중복 생성 방지 (`PROCESSED_MESSAGE_IDS`)

동일한 이메일이 여러 번 처리되어 **중복 Work Item**이 생성되는 것을 방지합니다.

| 항목 | 값 |
|------|-----|
| **저장 위치** | Script Properties → `PROCESSED_MESSAGE_IDS` |
| **저장 형식** | JSON 배열 `[{id: "messageId", ts: timestamp}, ...]` |
| **보관 기간** | 7일 (자동 정리) |
| **체크 시점** | 제외 필터 이전 (최우선 체크) |

**동작 원리**:
1. 이메일 처리 전 Gmail 메시지 ID가 이미 기록되어 있는지 확인
2. 기록되어 있으면 `⏭️ 중복 메시지 건너뛰기` 로그 후 스킵
3. 처리 성공 시 메시지 ID를 타임스탬프와 함께 기록
4. 7일 이상 지난 기록은 자동 삭제 (Script Properties 용량 관리)

**관련 함수**: `isAlreadyProcessed()`, `markAsProcessed()`, `getProcessedIds()`, `saveProcessedIds()`

---

## 🔧 제외 목록 변경 방법

### 도메인 추가

특정 도메인의 **모든** 이메일을 제외하려면 `EXCLUDED_DOMAINS`에 추가합니다.

```javascript
const EXCLUDED_DOMAINS = [
  "linkedin.com",
  "e.linkedin.com",
  "linkedin.mktgcenter.com",
  "newsletter.example.com"    // ← 새 도메인 추가
];
```

### 발신자 주소 추가

특정 발신자 **1명**의 이메일만 제외하려면 `EXCLUDED_SENDERS`에 추가합니다.

```javascript
const EXCLUDED_SENDERS = [
  "no-reply@appmail.pluralsight.com",
  "mssecurity-noreply@microsoft.com",
  "pgievent@microsoft.com",
  "no-reply@cncf.io",
  "replyto@email.microsoft.com",
  "email@email.microsoft.com",
  "no-reply@linuxfoundation.org",
  "noreply@microsoft.com",
  "m365dev@microsoft.com",
  "noreply@example.com"       // ← 새 발신자 추가
];
```

### 제목 키워드 추가

제목에 특정 키워드가 포함된 이메일을 제외하려면 `EXCLUDED_SUBJECT_KEYWORDS`에 추가합니다.

```javascript
const EXCLUDED_SUBJECT_KEYWORDS = [
  "[광고]",
  "Your weekly PIM digest",
  "CONGRATULATIONS",
  "[AD]"                      // ← 새 키워드 추가
];
```

### 도메인 vs 발신자 주소 vs 제목 키워드 — 어떤 것을 써야 할까?

| 상황 | 권장 방식 | 예시 |
|------|----------|------|
| 해당 도메인의 **모든** 메일을 제외하려 할 때 | `EXCLUDED_DOMAINS` | `linkedin.com` → 해당 도메인 모든 발신자 제외 |
| 한 도메인에서 **특정 발신자만** 제외하려 할 때 | `EXCLUDED_SENDERS` | `pgievent@microsoft.com` → microsoft.com의 다른 메일은 유지 |
| 같은 도메인의 여러 발신자를 제외해야 할 때 | 상황에 따라 판단 | 제외할 주소가 많으면 도메인 제외 검토 |
| **제목 기반**으로 광고/스팸 메일을 제외하려 할 때 | `EXCLUDED_SUBJECT_KEYWORDS` | `[광고]` → 제목에 포함된 메일 제외 |

---

## 🚀 배포 절차

제외 목록 변경 후 **3단계** 배포가 필요합니다:

### Step 1: Git 커밋 & 푸시

```bash
cd gmail-aoai-taskman-automation
git add scripts/gmail-trigger.gs docs/EXCLUSION-LIST.md
git commit -m "feat: add excluded sender/domain - <사유>"
git push origin main
```

### Step 2: Google Apps Script 배포

#### 방법 A: clasp CLI (권장)

```bash
cd clasp-temp
# Code.js를 최신 gmail-trigger.gs로 교체
cp ../gmail-aoai-taskman-automation/scripts/gmail-trigger.gs Code.js
clasp push
```

#### 방법 B: 수동 교체

1. [script.google.com](https://script.google.com) → **Email2ADO-Trigger** 열기
2. GitHub에서 최신 `scripts/gmail-trigger.gs` 복사
3. 편집기에 붙여넣기 → 저장

### Step 3: 동작 확인

1. Apps Script 편집기에서 `processNewEmails` 실행
2. **View > Logs** 확인:
   ```
   ⏭️ 제외 발신자 건너뛰기: Security alert (from: "Microsoft" <MSSecurity-noreply@microsoft.com>)
   ⏭️ 제외 제목 건너뛰기: [광고] 특별 할인 이벤트 (from: "Sender" <sender@example.com>)
   ```

---

## 📊 로그 형식

제외된 이메일은 Apps Script 로그에 아래 형식으로 기록됩니다:

```
⏭️ 중복 메시지 건너뛰기: <이메일 제목> (id: <메시지 ID>)
⏭️ 제외 발신자 건너뛰기: <이메일 제목> (from: <발신자 정보>)
⏭️ 제외 제목 건너뛰기: <이메일 제목> (from: <발신자 정보>)
```

### 로그 확인 방법

1. [script.google.com](https://script.google.com) → **Email2ADO-Trigger** 열기
2. 좌측 메뉴 **실행** 클릭
3. 최근 실행 기록에서 **상세 보기** 클릭

---

## 📝 변경 이력

| 2026-11-21 | v1.6.1 | 전송 실패 시 원본 라벨 유지 및 재시도, 성공 시 자동 읽음 처리 제거, 민감한 응답·예외 로그 마스킹 (저장소 코드; 원격 코드 완전 일치 여부 확인 필요) |

| 날짜 | 버전 | 변경 내용 |
|------|------|----------|
| 2026-02-22 | v1.5.0 | EXCLUDED_SENDERS 2개 주소 추가 (noreply, m365dev), EXCLUDED_SUBJECT_KEYWORDS 2개 추가 (PIM digest, CONGRATULATIONS), 중복 생성 방지 로직, 제목 대소문자 무시 비교 |
| 2026-02-16 | v1.4.0 | EXCLUDED_SENDERS 4개 주소 추가 (cncf, microsoft email, linuxfoundation), EXCLUDED_SUBJECT_KEYWORDS 추가 ([광고]) |
| 2026-02-16 | v1.3.0 | EXCLUSION-LIST.md 신규 생성, EXCLUDED_SENDERS 3개 주소 추가 |
| 2026-02-07 | v1.2.0 | EXCLUDED_DOMAINS 3개 도메인 추가 (linkedin.com 외) |

---

## 📚 관련 문서

| 문서 | 내용 |
|------|------|
| [GMAIL-INTEGRATION.md](GMAIL-INTEGRATION.md) | Gmail 연동 전체 가이드 |
| [TROUBLESHOOTING.md](TROUBLESHOOTING.md) | 문제 해결 가이드 |
| [CHANGELOG.md](CHANGELOG.md) | 전체 변경 이력 |
