# 📧 Email2ADO - Gmail 기반 이메일 자동화 시스템

> **한 줄 요약**: Gmail 필터 → Apps Script(5분 간격) → Logic App HTTP → Azure DevOps Issue(관리 ID) → Teams Power Automate 알림

**최종 업데이트**: 2026-11-21 | **Apps Script 저장소 코드**: v1.6.1 | **상태**: 합성 HTTP 테스트 Issue #893, 실제 Gmail 필터→스크립트→ADO Issue #894→Teams 카드 게시 작업 검증

> Gmail 실물 E2E(2026-11-21): 본인에게 보낸 식별 가능한 테스트 메일 1건에 `Email2ADO` 라벨이 붙고, 11:15 시간 기반 실행 후 `Email2ADO/Processed`로 이동했습니다. Azure DevOps Issue #894의 유형/제목이 일치하며, 같은 시각 Power Automate 실행에서 Teams의 `Post card in a chat or channel` 작업이 성공했습니다. Teams 클라이언트 화면에 실제 표시되는지는 별도 확인이 필요합니다.

> 현재 배포는 **AI 분석, ADO PAT, 관리형 Gmail/Teams/ADO API Connection을 사용하지 않습니다.** 운영 워크플로는 `Email2ADO-HTTP-Final-20261121`이며 기존 `Email2ADO-HTTP`와 중간 교체본은 비활성화되어 있습니다. 아래의 과거 Phase 이력은 운영 절차가 아닙니다. 기존 Logic App의 앱 설정을 Bicep으로 재배포하면 Teams 웹훅 설정이 덮어써질 수 있으므로 재배포 전에 설정 보존 방안을 확인하세요. 최종 전환 *이후* 실제 Gmail 자동 수신 경로는 별도 검증이 필요합니다.

> Apps Script는 Gmail을 실시간 감시하지 않고 5분 간격으로 확인합니다. 원문은 Gmail에서, 처리 결과는 Azure DevOps/Teams에서 확인하세요. 즉시 수신 알림은 Gmail 앱/브라우저 알림을 별도로 설정해야 합니다. 단계별 안내는 [docs/GMAIL-INTEGRATION.md](docs/GMAIL-INTEGRATION.md)를 참조하세요.

---

## 📖 문서 읽는 순서

| 순서 | 문서 | 목적 | 소요시간 |
|------|------|------|----------|
| 1️⃣ | **README.md** (현재) | 전체 이해 + 빠른 시작 | 5분 |
| 2️⃣ | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | 상세 아키텍처 설계 (WAF) | 15분 |
| 3️⃣ | [docs/DEPLOY.md](docs/DEPLOY.md) | Azure 배포 가이드 | 20분 |
| 4️⃣ | [docs/GMAIL-INTEGRATION.md](docs/GMAIL-INTEGRATION.md) | **Gmail 자동 연동 (Apps Script)** | 15분 |
| 5️⃣ | [docs/EXCLUSION-LIST.md](docs/EXCLUSION-LIST.md) | **이메일 제외 목록 관리** | 5분 |
| 6️⃣ | [docs/LOCAL-TESTING.md](docs/LOCAL-TESTING.md) | 로컬 개발 환경 설정 | 10분 |
| 📌 | [docs/HANDS-ON-GUIDE.md](docs/HANDS-ON-GUIDE.md) | **핸즈온 구축 가이드** | 2~3시간 |
| 📌 | [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) | 문제 해결 가이드 | 필요시 |
| 📌 | [docs/CHANGELOG.md](docs/CHANGELOG.md) | 변경 이력 | 필요시 |

---

## 🎯 시스템 개요

```mermaid
flowchart LR
    A["📧 Gmail<br/>필터: Email2ADO"] --> P["⏱️ Apps Script<br/>5분 폴링"]
    P -->|HTTP POST| B{"🔍 중복체크<br/>Table Storage"}
    B -->|신규 메일| C["📝 Azure DevOps Issue<br/>관리 ID"]
    B -->|중복 메일| D["✅ 종료<br/>중복 처리 방지"]
    C --> G["💬 Teams<br/>Power Automate"]
    G --> E["📦 Table Storage<br/>완료 기록"]
    
    style A fill:#4285f4,color:#fff
    style C fill:#0078d4,color:#fff
    style E fill:#f4a100,color:#fff
    style G fill:#6264a7,color:#fff
```

### 핵심 기능
| 기능 | 설명 | 기술 |
|------|------|------|
| 📧 **이메일 트리거** | Gmail 라벨 메일을 5분 간격으로 확인 (최대 10개 대화/회) | Apps Script → Logic App HTTP Trigger |
| 🔍 **중복 방지** | Message ID 기반 중복 체크 | Azure Table Storage + MSI |
| 📝 **Work Item 생성** | 제목/본문 기반 Issue 생성 (AI 요약 없음) | Azure DevOps REST API + 시스템 할당 관리 ID |
| 💬 **Teams 알림** | 채널 알림 (Adaptive Card) | Power Automate Workflow |

---

## 📁 프로젝트 구조

```
Email2ADO/
├── 📁 docs/                        # 📚 문서
│   ├── ARCHITECTURE.md             # 아키텍처 설계 (WAF 기반)
│   ├── DEPLOY.md                   # Azure 배포 가이드
│   ├── GMAIL-INTEGRATION.md        # Gmail 자동 연동 (Apps Script)
│   ├── LOCAL-TESTING.md            # 로컬 개발 환경
│   ├── TROUBLESHOOTING.md          # 문제 해결 가이드
│   ├── HANDS-ON-GUIDE.md           # 핸즈온 구축 가이드
│   ├── CHANGELOG.md                # 변경 이력
│   └── EXCLUSION-LIST.md           # 이메일 제외 목록 관리
│
├── 📁 src/                         # 소스 코드
│   └── Email2ADO-Workflow/         # Logic App Standard 워크플로우
│       ├── Email2ADO-HTTP/         # HTTP Trigger 정의 원본 (운영 워크플로 이름과 다름)
│       │   └── workflow.json       # 최종 워크플로에 복사한 정의
│       ├── Email2ADO-Gmail/        # ⚠️ Gmail Trigger (V1 제한)
│       │   └── workflow.json       
│       ├── connections.json        # API Connection 설정
│       ├── host.json               # 런타임 설정
│       └── local.settings.template.json  # 환경 변수 템플릿
│
├── 📁 infra/                       # Infrastructure as Code
│   ├── main.bicep                  # 메인 배포 파일
│   ├── modules/                    # Bicep 모듈
│   │   ├── storage.bicep           # Storage Account
│   │   ├── logic-app.bicep         # Logic App Standard
│   │   ├── key-vault.bicep         # Key Vault
│   │   └── api-connections.bicep   # API Connections
│   └── parameters/                 # 환경별 파라미터
│       └── zbtaskman.bicepparam    # prod 환경
│
├─ 📁 scripts/                     # 🆕 Gmail 연동 스크립트
│   └─ gmail-trigger.gs            # Google Apps Script (Gmail → HTTP)
│
├── 📁 tests/                       # 테스트
│
├── 📁 .github/                     # GitHub/Copilot 설정
│   └── copilot-instructions.md     # Copilot 운영 규칙
│
└── README.md                       # 현재 문서
```

---

## ☁️ Azure 리소스

### 리소스 목록

| 리소스 유형 | 이름 | 용도 | 인증 방식 |
|------------|------|------|----------|
| Resource Group | `rg-zb-taskman` | 리소스 그룹 | - |
| Logic App Standard | `email2ado-logic-prod` | 워크플로우 실행 | **MSI** |
| Storage Account | `<your-storage-account-name>` | Table Storage (중복 방지) | **MSI** |
| Apps Script | `Email2ADO-Trigger` | Gmail 라벨 폴링·최종 워크플로 호출 | Script Properties의 비공개 콜백 |
| Teams Power Automate | `Email2ADO-Notification-Rotated-Final-20261121` | 채널 카드 전송 | 비공개 앱 설정 |

> 이전 OpenAI·PAT·API Connection 리소스가 환경에 남아 있더라도 **현 운영 경로에서 사용한다는 의미는 아닙니다.**

### RBAC 역할 할당

| Principal | Role | Scope |
|-----------|------|-------|
| email2ado-logic-prod (MSI) | Storage Table Data Contributor | Storage Account |
| email2ado-logic-prod (MSI) | Azure DevOps 프로젝트 작업 항목 생성 권한 | Azure DevOps |

---

## 🚀 빠른 시작

### 사전 요구사항

```powershell
# 필수 도구 버전 확인
az --version          # Azure CLI 2.50+
func --version        # Azure Functions Core Tools 4.x

# Azure 로그인
az login
az account set --subscription "YOUR_SUBSCRIPTION_ID"
```

### 신규 환경 배포 및 기존 운영 인스턴스 변경

신규 환경은 [배포 가이드](docs/DEPLOY.md)의 인프라·워크플로 분리 절차를 확인하세요. **현재 운영 인스턴스에는 전체 Bicep 재배포나 전체 프로젝트 ZIP 게시를 실행하지 마세요.** 로컬 폴더의 워크플로 이름은 운영 중인 최종 이름과 다르므로, 운영 정의와 공유 앱 설정을 비교하고 대상 워크플로만 갱신해야 합니다. 서명된 콜백 값은 Git·명령 출력·채팅에 기록하지 않습니다.

### 로컬 개발 환경

```powershell
# 1. 환경 설정 파일 생성
cd src/Email2ADO-Workflow
cp local.settings.template.json local.settings.json

# 2. local.settings.json 편집 (실사용 설정만, 비밀 값은 저장소에 커밋 금지)
# - STORAGE_ACCOUNT_NAME

# 3. 로컬 실행
func start
```

---

## 🔐 보안 아키텍처

### 인증 방식

```
┌─────────────────────────────────────────────────────────────────────┐
│                         보안 아키텍처 (v2.4.0)                        │
├─────────────────────────────────────────────────────────────────────┤
│                                                                      │
│   [Gmail] ──Filter──▶ [Apps Script] ──SAS──▶ [HTTP Trigger]        │
│                        (5분 폴링; 최대 10개/회) (sig=...)          │
│                                                                      │
│   ⚠️ Easy Auth: 비활성화 (Apps Script 호출 허용)                     │
│                                                                      │
│   [Logic App MSI] ──RBAC──▶ [Table Storage]                         │
│                              (Storage Table Data Contributor)        │
│                                                                      │
│   [Logic App MSI] ──권한──▶ [Azure DevOps Issue]                    │
│   [Logic App] ──비공개 앱 설정──▶ [Teams Power Automate]           │
│                                                                      │
└─────────────────────────────────────────────────────────────────────┘
```

### 민감 정보 관리

| 항목 | 저장 위치 | 접근 방식 |
|------|----------|----------|
| Logic App 콜백 | Apps Script의 `WEBHOOK_URL` | 접근 권한 제한·로그 출력 금지 |
| Teams 알림 URL | Logic App의 `TEAMS_WORKFLOW_URL` | 앱 설정으로만 전달·로그 출력 금지 |
| Azure DevOps | 시스템 할당 관리 ID | PAT 대신 프로젝트 권한 부여 |

---

## ⚠️ 알려진 제한 사항

| 제한 | 원인 | 해결책 |
|------|------|--------|
| Gmail 트리거 Unhealthy | V1 커넥터 `connectionRuntimeUrl` 미지원 | HTTP Trigger 방식 사용 |
| Teams Graph API 불가 | `ChannelMessage.Send` Application 권한 없음 | Power Automate Workflow |
| Incoming Webhook 지원 중단 | Microsoft 2025.12 종료 예정 | Power Automate Workflow |

---

## 📋 Phase 진행 현황

| Phase | 내용 | 상태 | ADO Work Item |
|-------|------|------|---------------|
| Phase 0 | 프로젝트 초기화 및 계획 | ✅ Done | #205 |
| Phase 1 | Infrastructure as Code (Bicep) | ✅ Done | #206 |
| Phase 2 | Gmail 트리거 구성 | ✅ Done | #207 |
| Phase 3 | 핵심 기능 구현 | ✅ Done | #208 |
| Phase 4 | Azure OpenAI 통합 | ✅ Done | #209 |
| Phase 5 | Azure E2E 테스트 | ✅ Done | #210 |
| Phase 6 | 문서화 및 완료 | ✅ Done | #211 |
| Phase 7 | Key Vault 보안 강화 | ✅ Done | #213 |
| Phase 8 | V1 커넥터 제한 우회 | ✅ Done | #216 |
| Phase 9 | Azure WAF 보안 강화 | ✅ Done | #218 |
| Phase 10 | 프로젝트 문서 현행화 | ✅ Done | #219 |
| **Phase 11** | **Gmail 자동 연동 구성** | ✅ Done | #221 |

---

## 🔗 관련 링크

| 링크 | URL |
|------|-----|
| ADO 프로젝트 | https://dev.azure.com/azure-mvp/ZBTaskManager |
| Work Items | https://dev.azure.com/azure-mvp/ZBTaskManager/_workitems |
| Git 저장소 | https://github.com/zer0big/gmail-aoai-taskman-automation |
| Epic | https://dev.azure.com/azure-mvp/ZBTaskManager/_workitems/edit/204 |

---

## 📚 참고 문서

- [Azure Well-Architected Framework](https://learn.microsoft.com/en-us/azure/well-architected/)
- [Logic Apps Standard 보안](https://learn.microsoft.com/en-us/azure/logic-apps/logic-apps-securing-a-logic-app)
- [Key Vault MSI 인증](https://learn.microsoft.com/en-us/azure/logic-apps/authenticate-with-managed-identity)
- [Easy Auth](https://learn.microsoft.com/en-us/azure/app-service/overview-authentication-authorization)

---

## 📝 변경 이력 요약

| 버전 | 날짜 | 변경 내용 |
|------|------|----------|
| **v2.9.1** | 2026-11-21 | 최종 HTTP 워크플로로 콜백 이전·이전 경로 차단·Teams 플로 정리 (합성 E2E 확인; 전환 후 Gmail 자동 수신은 미확인) |
| **v2.9.0** | 2026-11-21 | 수신 확인 흐름/5분 지연 한계 문서화, 실패 재시도 및 원격 동기화 확인 필요 명시 (v1.6.0) |
| **v2.8.0** | 2026-02-22 | PIM digest + 중복 방지 + 필터 확장 (v1.5.0) |
| v2.7.0 | 2026-02-16 | 발신자 4건 추가, 제목 키워드 제외 필터 (v1.4.0) |
| v2.6.0 | 2026-02-16 | 발신자 주소 제외 필터 (v1.3.0), 제외 목록 관리 문서 추가 |
| v2.5.0 | 2026-02-07 | LinkedIn 도메인 제외 필터 (v1.2.0), 전체 문서 현행화 |
| v2.4.0 | 2026-01-31 | Gmail 자동 연동 (Google Apps Script), 문서 현행화 |
| v2.3.0 | 2026-01-30 | Azure WAF 보안 강화 (Key Vault 런타임, Easy Auth) |
| v2.2.0 | 2026-01-30 | Phase 8 - V1 커넥터 우회, E2E 테스트 완료 |
| v2.1.0 | 2026-01-30 | Key Vault 통합 (ADO PAT 보안 저장) |
| v2.0.0 | 2026-01-30 | Gmail 트리거 전환, rg-zb-taskman 배포 |
| v1.0.0 | 2026-01-24 | Office 365 기반 초기 버전 |

상세 내용은 [docs/CHANGELOG.md](docs/CHANGELOG.md) 참조
