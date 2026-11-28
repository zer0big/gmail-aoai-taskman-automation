# 🔧 문제 해결 가이드 (Troubleshooting)

Email2ADO 시스템 운영 중 발생할 수 있는 문제와 해결 방법을 정리합니다.

> **2026-11-21 운영 현황:** 구독 `3864b016-4594-40ad-a96b-4a08ac96b537`의 `rg-zb-taskman`에 Standard Logic App `email2ado-logic-prod`가 있습니다. `Email2ADO-HTTP-Final-20261121`만 활성화되어 있고 이전 두 HTTP 워크플로는 비활성화되어 있습니다. 아래의 과거 Gmail 커넥터/AI/PAT 문제 해결 절차는 최종 운영 경로가 아닙니다. 콜백 서명은 로그·문서에 출력하지 마세요.

---

## 📋 목차

1. [워크플로우 상태 문제](#1-워크플로우-상태-문제)
2. [인증 관련 문제](#2-인증-관련-문제)
3. [Azure OpenAI 문제](#3-azure-openai-문제)
4. [Azure DevOps 문제](#4-azure-devops-문제)
5. [Teams 알림 문제](#5-teams-알림-문제)
6. [Table Storage 문제](#6-table-storage-문제)
7. [배포 문제](#7-배포-문제)

---

## 1. 워크플로우 상태 문제

### 1.1 Email2ADO-Gmail Unhealthy

**증상**: Gmail 트리거 워크플로우가 Unhealthy 상태

**원인**: V1 커넥터가 Logic App Standard에서 `connectionRuntimeUrl` 속성을 지원하지 않음

**해결책**: 
- ✅ **Email2ADO-HTTP-Final-20261121** 워크플로우 사용 (HTTP Trigger 방식)
- ✅ **Google Apps Script**로 Gmail 모니터링 → HTTP POST 호출

**구성된 흐름** (문서/저장소 기준):
```
Gmail → Filter (라벨) → Apps Script (5분 폴링) → HTTP Trigger → Logic App
```

상세 설정: [docs/GMAIL-INTEGRATION.md](GMAIL-INTEGRATION.md) 참조

### 1.2 Apps Script 트리거 실패

**증상**: Gmail에 라벨이 붙어도 Work Item이 생성되지 않음

**진단 방법**:
1. Apps Script 실행 기록 확인:
   - script.google.com > Email2ADO-Trigger > Executions
   
2. 트리거 설정 확인:
   - script.google.com > Triggers > `processNewEmails` (5분 주기)

3. Apps Script의 `checkWebhookUrl` 실행 기록을 확인합니다. URL은 `WEBHOOK_URL` Script Properties에서 가져오며, 로그에는 설정 여부만 표시되어야 합니다. URL 전체나 SAS 서명은 코드/문서/채팅에 복사하지 마세요.

**일반적인 해결책**:
- DNS 오류 또는 리소스 없음: 먼저 올바른 구독·리소스 그룹에 Logic App이 존재하는지 확인합니다. 리소스가 없으면 URL만 재생성해도 복구되지 않습니다.
- SAS 서명 유출·만료: Logic App이 존재하는 경우 서명을 교체하고 새 콜백 URL을 Script Properties에 안전하게 저장합니다.
- 라벨 불일치: `SOURCE_LABEL`, `PROCESSED_LABEL` 확인
- `Email2ADO` 라벨이 남아 있는 실패 메일: HTTP 상태 코드와 Logic App 실행 기록을 확인합니다. 운영 v1.6.3의 `전송 시작`, `전송 완료`, `처리 예외: <단계>`, `처리 시간 예산 도달` 로그를 대조합니다. 전송 실패·시간 예산 도달 시 원본 라벨은 유지됩니다. URL·본문·발신자·제목·원문 예외는 자동 처리 로그에 남기지 않습니다.
- **2026-11-28 실패 분석:** 11월 27일 04:10:36 KST 및 11월 21일 20:10:36 KST의 `processNewEmails` 실패는 모두 약 480초 후 같은 `We're sorry, a server error occurred. Please wait a bit and try again.` 한 줄만 기록됐습니다. 이 정보만으로 Google 서비스, Gmail API, HTTP 호출 중 원인을 특정할 수 없습니다. 11월 28일 Gmail 원본 `Email2ADO` 레이블에는 대기 대화가 없었고 이후 성공 실행이 관찰됐지만 과거 메일별 무손실까지 입증하지는 않습니다. 다음 실패 때 Apps Script 실행의 안전한 단계 로그와 Logic App 실행 시간·상태만 대조하세요. URL이나 본문을 복사·출력하지 마세요.
- **2026-11-28 운영 반영 및 검증:** 기존 소스를 저장소 밖의 개인 파일로 백업(정규화 SHA-256 `ed629c5f6c3ab359798f1764abc4ec4c9a67c7e21255050ae23dd45f4943b807`)한 뒤 v1.6.3 준비본을 운영 `Email2ADO-Trigger`의 `Code.gs`에 저장했습니다. 별도 새로고침으로 운영 소스와 저장소 준비본의 정규화 SHA-256 `a4eb4686b478782c92ebd4e63c15ed4462699a8bc1b112e0486ab7b3af7329f7` 일치를 재확인했습니다. 트리거는 `processNewEmails`를 실행하는 Head 시간 기반 1개로 남아 있고, 저장 후 첫 15:55:36 KST 정기 실행은 `완료됨`(0.877초), 로그는 `처리할 새 이메일 없음`으로 확인했습니다. 15:52 KST Gmail 원본 `Email2ADO` 라벨은 대화 0건이었습니다. **신규 메일의 실제 전송·Logic App 후속 처리(E2E)는 테스트 메일을 발송하지 않아 검증되지 않았습니다.** Script Properties의 `WEBHOOK_URL`, 트리거 주기, Azure 워크플로는 변경하지 않았습니다.
- [Google 실행 제한(6분)](https://developers.google.com/apps-script/guides/services/quotas#current_limitations), [URL Fetch timeoutSeconds](https://developers.google.com/apps-script/reference/url-fetch/url-fetch-app#fetchurl-params), [스크립트 잠금](https://developers.google.com/apps-script/reference/lock/lock-service#getScriptLock), [트리거 오류 진단](https://developers.google.com/apps-script/guides/triggers/installable#errors_in_triggers)을 참고하세요. 480초 기록을 6분 제한과 동일시하거나 Google 장애로 확정하지 않습니다.
- Gmail 원문은 보이나 Teams 알림이 없음: 5분 폴링 지연을 고려하고, Apps Script 실행 결과와 Logic App 실행 상태를 각각 확인합니다. Gmail 수신 자체가 Teams 알림 성공을 의미하지 않습니다.

**원문 메일을 즉시 확인하려면:** Gmail 앱의 계정 설정에서 새 메일 알림을 켜세요. 라벨 알림을 원하면 Gmail 앱의 **설정 → 계정 → 라벨 관리 → Email2ADO**에서 동기화 및 알림을 설정합니다. 단계별 안내는 [GMAIL-INTEGRATION.md](GMAIL-INTEGRATION.md)를 참조하세요.

```powershell
# 워크플로우 상태 확인
az rest --method GET `
  --uri "https://management.azure.com/subscriptions/{subId}/resourceGroups/rg-zb-taskman/providers/Microsoft.Web/sites/email2ado-logic-prod/workflows?api-version=2023-01-01" `
  | ConvertFrom-Json | ForEach-Object { $_.value | Select-Object name, @{n='health';e={$_.properties.health.state}} }
```

### 1.3 워크플로우 실행 실패

**진단 방법**:

```powershell
# 최종 운영 워크플로의 최근 실행 기록 조회
$runId = az rest --method GET `
  --uri "https://management.azure.com/subscriptions/{subId}/resourceGroups/rg-zb-taskman/providers/Microsoft.Web/sites/email2ado-logic-prod/hostruntime/runtime/webhooks/workflow/api/management/workflows/Email2ADO-HTTP-Final-20261121/runs?api-version=2023-01-01" `
  | ConvertFrom-Json | Select-Object -ExpandProperty value | Select-Object -First 1 -ExpandProperty name

# 실행 상세 조회
az rest --method GET `
  --uri "https://management.azure.com/subscriptions/{subId}/resourceGroups/rg-zb-taskman/providers/Microsoft.Web/sites/email2ado-logic-prod/hostruntime/runtime/webhooks/workflow/api/management/workflows/Email2ADO-HTTP-Final-20261121/runs/$runId?api-version=2023-01-01"
```

---

## 2. 인증 관련 문제

### 2.1 MSI 인증 실패 - "Unauthorized"

**증상**: 
```
The client '...' does not have authorization to perform action '...'
```

**해결책**:

1. **RBAC 역할 확인**:
```powershell
$logicAppPrincipalId = az functionapp identity show `
  --name email2ado-logic-prod `
  --resource-group rg-zb-taskman `
  --query principalId -o tsv

# 할당된 역할 확인
az role assignment list --assignee $logicAppPrincipalId --query "[].{role:roleDefinitionName, scope:scope}" -o table
```

2. **필요한 역할 할당**:
```powershell
# Storage Table Data Contributor
az role assignment create --assignee $logicAppPrincipalId `
  --role "Storage Table Data Contributor" `
  --scope "/subscriptions/{subId}/resourceGroups/rg-zb-taskman/providers/Microsoft.Storage/storageAccounts/{storageAccount}"

# Cognitive Services OpenAI User
az role assignment create --assignee $logicAppPrincipalId `
  --role "Cognitive Services OpenAI User" `
  --scope "/subscriptions/{subId}/resourceGroups/rg-zb-taskman/providers/Microsoft.CognitiveServices/accounts/zb-taskman"

# Key Vault Secrets User
az role assignment create --assignee $logicAppPrincipalId `
  --role "Key Vault Secrets User" `
  --scope "/subscriptions/{subId}/resourceGroups/rg-zb-taskman/providers/Microsoft.KeyVault/vaults/kv-zbtask-prod"
```

### 2.2 Key Vault 접근 실패

**증상**:
```
Access denied. Caller was not found on any access policy.
```

**해결책**:

1. Key Vault RBAC 모드 확인:
```powershell
az keyvault show --name kv-zbtask-prod --query "properties.enableRbacAuthorization" -o tsv
```

2. RBAC 모드가 `true`인 경우 역할 할당 필요
3. RBAC 모드가 `false`인 경우 Access Policy 추가 필요

### 2.3 Easy Auth 인증 (v2.4.0 비활성화)

> ⚠️ **v2.4.0**: Google Apps Script에서 HTTP 호출을 허용하기 위해 Easy Auth를 **비활성화**했습니다.
> URL의 SAS 서명(`sig` 파라미터)으로 보안을 유지합니다.

**현재 상태 확인**:
```powershell
az webapp auth show --name email2ado-logic-prod --resource-group rg-zb-taskman --query enabled
# 결과: false (비활성화됨)
```

**SAS URL 교체 필요 시**:
1. 이전 워크플로의 서명 주소는 앱 키 재생성만으로 차단되지 않을 수 있습니다. 워크플로 격리/비활성화 및 새 콜백 검증 절차를 사용하세요.
2. 최종 콜백은 Apps Script 프로젝트의 **Script Properties**에 `WEBHOOK_URL`로 비공개 설정합니다. 스크립트 소스에 값을 넣거나 출력하지 않습니다.
3. 이전 서명 주소가 차단되고 새 주소만 동작하는지 응답 코드로 확인합니다.

---

## 3. Azure OpenAI 문제

### 3.1 "InvalidAuthenticationTokenAudience" 오류

**증상**:
```
The access token has been obtained from wrong audience or resource
```

**원인**: `audience` 값이 잘못됨

**해결책**: workflow.json에서 audience 확인
```json
"authentication": {
  "type": "ManagedServiceIdentity",
  "audience": "https://cognitiveservices.azure.com"  // ← 올바른 값
}
```

### 3.2 "DeploymentNotFound" 오류

**증상**:
```
The API deployment for this resource does not exist
```

**해결책**:

1. 배포 이름 확인:
```powershell
az cognitiveservices account deployment list `
  --name zb-taskman `
  --resource-group rg-zb-taskman `
  --query "[].name" -o tsv
```

2. App Setting 업데이트:
```powershell
az functionapp config appsettings set `
  --name email2ado-logic-prod `
  --resource-group rg-zb-taskman `
  --settings "AZURE_OPENAI_DEPLOYMENT_NAME=gpt-4o"
```

### 3.3 Rate Limit 초과

**증상**:
```
Requests to the ChatCompletions_Create Operation under Azure OpenAI API version have exceeded token rate limit
```

**해결책**:
- Retry Policy가 이미 적용되어 있으므로 자동 재시도됨
- 지속적인 문제 시 Azure OpenAI 할당량 증가 요청

---

## 4. Azure DevOps 문제

### 4.1 Work Item 생성 실패 - 401

**증상**:
```
TF400813: The user '' is not authorized to access this resource.
```

**원인**: PAT 만료 또는 권한 부족

**해결책**:

1. PAT 유효성 확인:
```powershell
$pat = az keyvault secret show `
  --vault-name kv-zbtask-prod `
  --name ado-pat `
  --query value -o tsv

# PAT 테스트
$base64Auth = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes(":$pat"))
Invoke-RestMethod -Uri "https://dev.azure.com/azure-mvp/_apis/projects?api-version=7.1" `
  -Headers @{ Authorization = "Basic $base64Auth" }
```

2. 새 PAT 생성 및 Key Vault 업데이트:
```powershell
az keyvault secret set `
  --vault-name kv-zbtask-prod `
  --name ado-pat `
  --value "NEW_PAT_VALUE"
```

### 4.2 필드 업데이트 실패

**증상**: Work Item은 생성되지만 특정 필드가 업데이트되지 않음

**원인**: VSTS 커넥터 제약 (AssignedTo, Tags 필드)

**해결책**: HTTP Action + PAT 방식 사용 (현재 구현됨)

---

## 5. Teams 알림 문제

### 5.1 Incoming Webhook 오류

**증상**:
```
Connector configuration not found or connector has been disabled
```

**원인**: Microsoft가 Incoming Webhook을 지원 중단 (2025년 12월)

**해결책**: Power Automate Workflow 사용 (현재 구현됨)

### 5.2 Power Automate Workflow 실패

**증상**: Teams 알림이 수신되지 않음

**진단 방법**:

1. Workflow URL 확인:
```powershell
az functionapp config appsettings list `
  --name email2ado-logic-prod `
  --resource-group rg-zb-taskman `
  --query "[?name=='TEAMS_WORKFLOW_URL'].value" -o tsv
```

2. URL 직접 테스트:
```powershell
$workflowUrl = "YOUR_WORKFLOW_URL"
$testPayload = @{
  type = "message"
  attachments = @(
    @{
      contentType = "application/vnd.microsoft.card.adaptive"
      content = @{
        type = "AdaptiveCard"
        version = "1.4"
        body = @(@{ type = "TextBlock"; text = "Test Message" })
      }
    }
  )
} | ConvertTo-Json -Depth 10

Invoke-RestMethod -Uri $workflowUrl -Method POST -Body $testPayload -ContentType "application/json"
```

---

## 6. Table Storage 문제

### 6.1 테이블 조회 실패

**증상**:
```
The table specified does not exist
```

**해결책**:

1. 테이블 존재 확인:
```powershell
az storage table list `
  --account-name <your-storage-account-name> `
  --auth-mode login `
  --query "[].name" -o tsv
```

2. 테이블 생성:
```powershell
az storage table create `
  --name ProcessedEmails `
  --account-name <your-storage-account-name> `
  --auth-mode login
```

### 6.2 중복 체크 실패

**증상**: 동일한 이메일이 여러 번 처리됨

**원인**: MessageId 인코딩 문제

**확인**:
```powershell
# Table Storage 데이터 조회
az storage entity query `
  --table-name ProcessedEmails `
  --account-name <your-storage-account-name> `
  --auth-mode login `
  --query "items[*].{RowKey:RowKey, Subject:Subject, Status:Status}" -o table
```

---

## 7. 배포 문제

### 7.1 ZIP 배포 실패

**증상**:
```
Deployment endpoint responded with status code 500
```

**해결책**:

1. Logic App 상태 확인:
```powershell
az functionapp show `
  --name email2ado-logic-prod `
  --resource-group rg-zb-taskman `
  --query "state" -o tsv
```

2. Logic App 재시작:
```powershell
az functionapp restart `
  --name email2ado-logic-prod `
  --resource-group rg-zb-taskman
```

3. 다시 배포:
```powershell
az functionapp deployment source config-zip `
  --name email2ado-logic-prod `
  --resource-group rg-zb-taskman `
  --src "./deploy.zip"
```

### 7.2 Bicep 배포 실패

**증상**: 리소스 이름 충돌 또는 SKU 제한

**해결책**:

1. 배포 오류 상세 확인:
```powershell
az deployment group show `
  --resource-group rg-zb-taskman `
  --name main `
  --query "properties.error" -o json
```

2. 일반적인 해결책:
   - Storage Account 이름 고유성 확인 (24자 이내, 소문자/숫자만)
   - 리전별 SKU 가용성 확인

---

## 📞 지원 요청

위 방법으로 해결되지 않는 경우:

1. **Azure Support**: Azure Portal → Help + support
2. **ADO Work Item**: https://dev.azure.com/azure-mvp/ZBTaskManager/_workitems
3. **담당자**: your-email@example.com

---

**작성**: 2026-01-31 | **최종 수정**: 2026-02-07 | **버전**: v2.5.0
