# 🚀 Azure 배포 가이드

이 문서는 Email2ADO 시스템을 **새로운 Azure 환경에 처음부터 배포**하는 방법을 단계별로 설명합니다.

**예상 소요 시간**: 약 30분

> **운영 인스턴스 주의 (2026-11-21):** `rg-zb-taskman`의 Standard Logic App
> `email2ado-logic-prod`는 현재 `Email2ADO-HTTP-Final-20261121`만 활성화되어 있습니다.
> 기존 `Email2ADO-HTTP`와 중간 교체본 `Email2ADO-HTTP-Rotated-20261121`은
> 서명된 이전 호출 주소를 차단하기 위해 비활성화했습니다. Apps Script의 `WEBHOOK_URL`은
> 최종 워크플로의 콜백과 일치하도록 별도 설정되어 있습니다. Teams는
> `Email2ADO-Notification-Rotated-Final-20261121`만 활성화되어 있습니다.
> 이 문서의 최초 배포 절차나 기존 Bicep 파일을 운영 인스턴스에 그대로 재실행하면
> `TEAMS_WORKFLOW_URL` 앱 설정이 덮어써질 수 있습니다. 전체 프로젝트 ZIP 게시 시에는
> 운영 워크플로 이름·비활성화 상태도 달라질 수 있습니다.
> 먼저 운영 구성을 수출·비교하고 비밀 값은 출력하지 마세요. 최종 워크플로는
> 중복 요청 HTTP 200 및 합성 요청으로 ADO Issue #898 생성·Teams 전송을 확인했으며,
> 이전 두 워크플로 콜백은 HTTP 409를 반환했습니다. 최종 교체 후 *실제 Gmail 메일*
> 유입 검증은 별도로 수행해야 합니다.

> **아래 4·5·7절은 과거 PAT·API Connection·Easy Auth 방식의 기록입니다. 현 MVP 배포 절차로 실행하지 마세요.** 현재 경로는 관리 ID로 Azure DevOps에 접근하고, HTTP 트리거는 비공개 서명 URL을 사용합니다. 6절의 전체 ZIP 게시는 신규/격리된 환경에서만 사용하세요.

---

## 📋 목차

1. [사전 요구사항](#1-사전-요구사항)
2. [리소스 그룹 생성](#2-리소스-그룹-생성)
3. [Bicep 인프라 배포](#3-bicep-인프라-배포)
4. [Key Vault Secret 설정](#4-key-vault-secret-설정)
5. [API Connection OAuth 인증](#5-api-connection-oauth-인증)
6. [워크플로우 배포](#6-워크플로우-배포)
7. [Easy Auth 구성](#7-easy-auth-구성)
8. [Teams Workflow 설정](#8-teams-workflow-설정)
9. [E2E 테스트](#9-e2e-테스트)
10. [문제 해결](#10-문제-해결)

---

## 1. 사전 요구사항

### 필수 도구

```powershell
# Azure CLI 버전 확인 (2.50 이상)
az --version

# Azure Functions Core Tools 버전 확인 (4.x)
func --version

# 설치가 필요한 경우
# Azure CLI: https://learn.microsoft.com/ko-kr/cli/azure/install-azure-cli
# Functions Core Tools: https://learn.microsoft.com/ko-kr/azure/azure-functions/functions-run-local
```

### Azure 로그인

```powershell
# Azure 로그인
az login

# 구독 확인
az account show --query "{name:name, id:id}" -o table

# 구독 변경 (필요시)
az account set --subscription "YOUR_SUBSCRIPTION_ID"
```

### 필요한 권한

| 권한 | 용도 |
|------|------|
| Subscription Contributor | 리소스 그룹 및 리소스 생성 |
| Microsoft Entra ID App Registration | Easy Auth 구성 |
| Azure DevOps Project Admin | Work Item 생성 권한 |

---

## 2. 리소스 그룹 생성

```powershell
# 변수 설정
$resourceGroup = "rg-email2ado-prod"
$location = "koreacentral"

# 리소스 그룹 생성
az group create --name $resourceGroup --location $location --tags Project=Email2ADO Environment=prod

# 확인
az group show --name $resourceGroup --query "{name:name, location:location}" -o table
```

---

## 3. Bicep 인프라 배포

### 3.1 파라미터 파일 수정

`infra/parameters/zbtaskman.bicepparam` 파일을 환경에 맞게 수정합니다:

```bicep
using '../main.bicep'

// 리소스 이름 접두사 (3-10자, 영숫자)
param namePrefix = 'email2ado'

// 환경 (dev 또는 prod)
param environment = 'prod'

// Azure DevOps 설정
param adoOrganization = 'YOUR_ADO_ORG'
param adoProject = 'YOUR_ADO_PROJECT'

// 현 MVP에서는 Azure OpenAI 파라미터가 필요하지 않습니다.
```

### 3.2 배포 실행

```powershell
cd infra

# 배포 미리보기 (what-if)
az deployment group what-if `
  --resource-group $resourceGroup `
  --template-file main.bicep `
  --parameters parameters/zbtaskman.bicepparam

# 실제 배포
az deployment group create `
  --resource-group $resourceGroup `
  --template-file main.bicep `
  --parameters parameters/zbtaskman.bicepparam `
  --query "{status:properties.provisioningState, outputs:properties.outputs}" `
  -o json
```

### 3.3 배포 출력값 확인

```powershell
# 배포된 리소스 확인
az deployment group show `
  --resource-group $resourceGroup `
  --name main `
  --query "properties.outputs" -o json
```

**주요 출력값**:
- `logicAppName`: Logic App 이름
- `storageAccountName`: Storage Account 이름
- `keyVaultName`: Key Vault 이름

---

## 4. Key Vault Secret 설정 (과거 PAT 방식, 현 운영 미사용)

### 4.1 ADO PAT 생성

1. Azure DevOps → User Settings → Personal Access Tokens
2. **New Token** 클릭
3. 설정:
   - Name: `Email2ADO-PAT`
   - Expiration: 1년 (권장)
   - Scopes: 
     - Work Items: Read & Write
     - Project and Team: Read

### 4.2 Key Vault에 PAT 저장

```powershell
$keyVaultName = "kv-email2ado-prod"  # 배포된 Key Vault 이름
$adoPat = "YOUR_ADO_PAT_HERE"

# Secret 저장
az keyvault secret set `
  --vault-name $keyVaultName `
  --name "ado-pat" `
  --value $adoPat

# 확인
az keyvault secret show `
  --vault-name $keyVaultName `
  --name "ado-pat" `
  --query "{name:name, enabled:attributes.enabled}" -o table
```

---

## 5. API Connection OAuth 인증 (과거 방식, 현 운영 미사용)

Azure Portal에서 각 API Connection에 대해 OAuth 인증을 수행합니다.

### 5.1 Gmail Connection

1. Azure Portal → API Connections → `gmail-prod`
2. **Edit API connection** 클릭
3. **Authorize** 클릭
4. Google 계정으로 로그인 및 권한 허용
5. **Save** 클릭

### 5.2 Teams Connection

1. Azure Portal → API Connections → `teams-prod`
2. **Edit API connection** 클릭
3. **Authorize** 클릭
4. Microsoft 365 계정으로 로그인
5. **Save** 클릭

### 5.3 Azure DevOps Connection

1. Azure Portal → API Connections → `visualstudioteamservices-prod`
2. **Edit API connection** 클릭
3. **Authorize** 클릭
4. Azure DevOps 계정으로 로그인
5. **Save** 클릭

---

## 6. 워크플로우 배포

### 6.1 App Settings 확인/수정

```powershell
$logicAppName = "email2ado-logic-prod"

# 설정 이름만 확인 (값을 출력하면 비밀 URL이 노출됩니다)
az functionapp config appsettings list `
  --name $logicAppName `
  --resource-group $resourceGroup `
  --query "[].name" -o table

# 공유 앱 설정 수정은 기존 값을 안전한 저장소에 백업·비교한 뒤 별도 승인 하에 수행하세요.
# 운영 Teams 콜백은 TEAMS_WORKFLOW_URL로 관리하며 저장소·로그에 값을 넣지 않습니다.
```

### 6.2 워크플로우 ZIP 배포 (신규·격리된 환경만)

운영 사이트에 이 명령을 실행하면 최종 워크플로를 덮어쓰거나 비활성화했던 원본을 다시 게시할 수 있습니다. 현 운영은 포털에서 만든 최종 워크플로에 [워크플로 정의 원본](../src/Email2ADO-Workflow/Email2ADO-HTTP/workflow.json)을 개별 적용한 상태입니다.

```powershell
cd src/Email2ADO-Workflow

# ZIP 파일 생성
Compress-Archive -Path "./*" -DestinationPath "./deploy.zip" -Force

# 배포
az functionapp deployment source config-zip `
  --name $logicAppName `
  --resource-group $resourceGroup `
  --src "./deploy.zip"

# 배포 상태 확인
az functionapp deployment list `
  --name $logicAppName `
  --resource-group $resourceGroup `
  --query "[0].{status:status, endTime:endTime}" -o table
```

### 6.3 워크플로우 상태 확인

```powershell
# 워크플로우 Health 상태 확인
az rest --method GET `
  --uri "https://management.azure.com/subscriptions/{subscriptionId}/resourceGroups/$resourceGroup/providers/Microsoft.Web/sites/$logicAppName/workflows?api-version=2023-01-01" `
  | ConvertFrom-Json | Select-Object -ExpandProperty value | ForEach-Object { Write-Host "$($_.name): $($_.properties.health.state)" }
```

**예상 결과**:
새 환경에서 게시한 워크플로별 상태를 개별 확인하세요. 운영 환경에서는 `Email2ADO-HTTP-Final-20261121`만 활성화되어야 합니다.

---

## 7. Easy Auth 구성 (과거 방식, 현 운영에서 활성화 금지)

HTTP Trigger에 Microsoft Entra ID 인증을 추가합니다.

### 7.1 App Registration 생성

```powershell
$appName = "Email2ADO-HTTP-Auth"
$replyUrl = "https://$logicAppName.azurewebsites.net/.auth/login/aad/callback"

# 기존 앱 확인
$existingApp = az ad app list --display-name $appName --query "[0].appId" -o tsv

if ($existingApp) {
    Write-Host "기존 App Registration 사용: $existingApp"
    $appId = $existingApp
} else {
    # 새 App Registration 생성
    $appId = az ad app create `
      --display-name $appName `
      --sign-in-audience "AzureADMyOrg" `
      --web-redirect-uris $replyUrl `
      --query "appId" -o tsv
    Write-Host "App Registration 생성: $appId"
}
```

### 7.2 Easy Auth 활성화

```powershell
$tenantId = az account show --query "tenantId" -o tsv

az webapp auth update `
  --name $logicAppName `
  --resource-group $resourceGroup `
  --enabled true `
  --action LoginWithAzureActiveDirectory `
  --aad-client-id $appId `
  --aad-token-issuer-url "https://sts.windows.net/$tenantId/"
```

---

## 8. Teams Workflow 설정

Teams Incoming Webhook이 지원 중단되므로 Power Automate Workflow를 사용합니다.

### 8.1 Teams에서 Workflow 생성

1. Microsoft Teams → 알림을 받을 채널 선택
2. 채널 옵션(⋯) → **Workflows** 클릭
3. **"Post to a channel when a webhook request is received"** 템플릿 선택
4. 생성 완료 후 **Workflow URL** 복사

### 8.2 App Setting 업데이트

최종 Teams 플로 URL은 운영 Logic App의 `TEAMS_WORKFLOW_URL` 앱 설정에 비공개로 저장합니다. 값 전체를 명령 기록·로그·Git에 남기지 마세요. 변경 전후에 기존 공유 앱 설정의 보존 여부를 확인해야 하며, Bicep 재배포 시 이 설정을 별도로 보호해야 합니다.

---

## 9. E2E 테스트

### 9.1 HTTP Trigger URL 조회

```powershell
# 콜백 값은 변수에만 보관; 화면 출력·로그 기록 금지
$triggerUrl = (az rest --method POST `
  --uri "https://management.azure.com/subscriptions/{subscriptionId}/resourceGroups/$resourceGroup/providers/Microsoft.Web/sites/$logicAppName/hostruntime/runtime/webhooks/workflow/api/management/workflows/Email2ADO-HTTP-Final-20261121/triggers/HTTP_Trigger/listCallbackUrl?api-version=2025-05-01" `
  -o json | ConvertFrom-Json).value
Write-Output "콜백 조회됨: $([bool]$triggerUrl)"
```

### 9.2 테스트 요청 전송

```powershell
$testPayload = @{
    messageId = "test-" + (Get-Date -Format "yyyyMMddHHmmss")
    subject = "[E2E Test] 배포 검증 테스트"
    body = "이것은 배포 검증을 위한 테스트 이메일입니다."
    from = "test@example.com"
    to = "admin@example.com"
    receivedDateTime = (Get-Date).ToUniversalTime().ToString('o')
} | ConvertTo-Json

  # 응답 본문/서명 URL은 출력하지 않습니다. 이 테스트는 ADO Issue·Teams 카드 1건을 생성합니다.
  $testResult = Invoke-RestMethod -Uri $triggerUrl -Method POST -Body $testPayload -ContentType "application/json"
  Write-Output "처리 상태: $($testResult.status); Issue ID: $($testResult.workItemId)"
```

### 9.3 결과 확인

1. **Azure DevOps**: 새 Work Item 생성 확인
2. **Teams 채널**: 알림 메시지 수신 확인
3. **Table Storage**: ProcessedEmails 테이블에 레코드 확인

---

## 10. 문제 해결

문제가 발생하면 [docs/TROUBLESHOOTING.md](TROUBLESHOOTING.md)를 참조하세요.

### 빠른 확인 목록

| 확인 항목 | 확인 방법 |
|----------|----------|
| 워크플로우 상태 | Azure Portal → Logic App → Workflows |
| 실행 기록 | Azure Portal → Logic App → Workflow runs |
| App Settings | Azure Portal → Logic App → Configuration |
| Key Vault 접근 | Key Vault → Access policies (MSI 확인) |
| RBAC 역할 | Azure Portal → Logic App → Identity → Role assignments |

---

## 📚 관련 문서

- [README.md](../README.md) - 프로젝트 개요
- [ARCHITECTURE.md](ARCHITECTURE.md) - 아키텍처 설계
- [TROUBLESHOOTING.md](TROUBLESHOOTING.md) - 문제 해결
- [GMAIL-INTEGRATION.md](GMAIL-INTEGRATION.md) - Gmail 자동 연동

---

**작성**: 2026-01-30 | **최종 수정**: 2026-02-07 | **버전**: v2.5.0
