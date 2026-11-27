# 운영 반영: 설명 형식 변경 확인

> **상태 (2026-11-27):** 운영 Google Apps Script v1.6.2 저장 및 별도 탭 재조회 확인. Azure 운영 워크플로 `Email2ADO-HTTP-Final-20261121`의 설명 형식을 Portal의 클래식 Code 보기에서 저장했습니다. 인증된 ARM 재조회 결과 설명은 준비된 신버전과 일치하며 워크플로 정의 전체도 준비본과 일치합니다. 운영 상태는 Enabled·Healthy입니다. 로컬 회귀 테스트 4개가 통과했습니다. 비광고 테스트 메일 1건으로 Gmail → Apps Script → Logic App → 새 Azure DevOps Issue → Teams 카드 표시까지 확인했습니다. 별도 `(광고)` 실메일 1건은 처리 완료 레이블로 이동했고, 같은 제목의 Issue는 0건이며 Logic App 신규 실행은 관찰되지 않았습니다.

## 적용 및 독립 검증 기록

1. 한글·이모지를 보존한 운영 정의의 비공개 백업을 저장소 밖에 보관했습니다. Portal Code 보기의 운영 정의가 이 백업과 정확히 일치함을 확인하고, `/fields/System.Description` 값 한 곳만 준비본으로 바꿨습니다. 저장 전 편집기 정의 전체가 준비본과 일치함을 확인했습니다.
2. 클래식 Code 보기에서 **Save** 후 Portal에서 `Successfully saved workflow` 알림을 확인했습니다. 별도 인증된 ARM GET 결과 HTTP 200, 설명 항목 1개, 설명 값 및 `workflow.json` 정의 전체가 준비본과 일치하며 `flowState=Enabled`, `health.state=Healthy`였습니다. 다른 파일은 반환되지 않았습니다.
3. 오전 8:15(KST) 본인 계정으로 비광고 테스트 메일 1건(`Microsoft MVP [Email2ADO-E2E-20261127-0815]`)을 보냈습니다. Gmail 필터가 `Email2ADO`를 적용했고, 5분 폴링 후 `Email2ADO/Processed`로 이동했습니다. 운영 실행 `08584058716474223741466486677CU00`은 08:20:38(KST)에 시작하여 Succeeded로 종료됐습니다. `Create_ADO_WorkItem_HTTP`는 Succeeded/OK, `Send_Teams_Notification_HTTP`는 Succeeded/Accepted(HTTP 202), 완료 기록은 Succeeded/Created였습니다. 초기 중복 조회의 NotFound는 새 메시지에 예상되는 404이며 분기가 정상 진행됐습니다.
4. 새 Azure DevOps 테스트 Issue #927의 설명에서 제목과 같던 본문 첫 줄이 제거되고, 나머지 줄이 `<br>`로 분리되며 `<b>`가 실제 굵은 글씨가 아닌 문자로 표시되는 것을 확인했습니다. 사용자가 제공한 Teams 화면 캡처에서도 오전 8:20에 Work Item #927 카드가 표시되고, 본문 줄바꿈과 `<b>` 문자 표시가 확인됐습니다. HTTP 202만이 아니라 실제 카드 표시까지 확인된 상태입니다. 검증 후 Issue #927의 제목·유형·프로젝트를 재조회하고 **휴지통으로 이동**했으며, 휴지통에서 동일 ID와 제목을 재확인했습니다. 영구 파기는 하지 않았고, 이미 생성된 다른 Issue 설명이나 Gmail 원문은 자동 수정되지 않습니다.
5. Gmail 로그인 후 본인 계정으로 `Microsoft MVP (광고) Email2ADO-AD-VERIFY-20261127-01` 제목의 광고 제외 테스트 메일 **1건**을 보냈습니다. Gmail 검색에서 `Email2ADO` 레이블 적용과 오후 5:57(KST) 수신을 확인했고, 운영 `processNewEmails`의 오후 6:00:36(KST) 시간 기반 실행은 `완료됨`이었습니다. 이후 동일 메일이 `Email2ADO/Processed`로 이동했으며, 처리 후 Azure DevOps WIQL에서 **정확히 같은 제목의 Work Item 0건**을 확인했습니다. 조회한 활성 Logic App 최신 실행은 오전 8:20(KST)으로, 테스트 메일 이후 새 실행이 없었습니다. 이 관찰 결과는 제외 동작과 일치합니다. Apps Script의 개별 제외 로그와 Teams 화면에서 카드 부재는 직접 확인하지 않았으므로 별도 직접 확인으로 주장하지 않습니다.

### 배포 차단 원인과 안전한 대안

- `az webapp deploy --type static`으로 파일 하나만 배포하려 했으나, 첫 시도는 `Source and destination path must have identical roots. Move will not work across volumes.` (HTTP 500), 두 번째 경로 시도는 `Zip deployment failed`로 종료됐습니다. 두 시도 모두 이후의 운영 정의 재조회 결과 변경 없음.
- 추가 경로 추측이나 전체 ZIP/Bicep 재배포 대신 [Azure Portal의 Standard 워크플로 Code 보기](https://learn.microsoft.com/azure/logic-apps/designer-overview#switch-between-designer,-code,-and-run-history-views)를 사용했습니다. 이번에는 클래식 Code 보기의 **Save**를 사용했고, 운영 ARM 정의 재조회로 반영을 검증했습니다.

## 작업자가 지켜야 할 적용 범위

- Azure: 최종 활성 워크플로의 `Create_ADO_WorkItem_HTTP` 액션에서 `System.Description` 필드 **한 개만** 변경. 먼저 운영 정의를 비공개로 보관하고 나머지 필드는 그대로 둡니다. 저장 후 동일 필드 재조회, 활성 상태 및 이전 워크플로 비활성 상태 재확인. 전체 프로젝트 ZIP 게시나 Bicep 재배포를 **하지 않습니다**.
- Google: 운영 스크립트를 먼저 비공개로 백업·비교. `(광고)` 제외 및 제목과 동일한 본문 첫 줄 제거 **두 변경만** 적용. 운영 코드가 저장소와 다른 경우 전체 파일을 무조건 덮어쓰지 않습니다. Script Properties의 `WEBHOOK_URL`, 트리거와 메일 레이블 설정은 그대로 둡니다.
- 검증: 비광고 테스트 메일의 새 Issue 줄바꿈·HTML 이스케이프와 사용자가 제공한 Teams 카드 화면을 확인했습니다. `(광고)` 제외는 로컬 회귀 테스트와 별도 광고 실메일 1건에서 처리 완료 레이블 이동, 정확한 제목의 Issue 0건 및 Logic App 신규 실행 없음으로 확인했습니다. 첫 추가 테스트 시도는 Gmail 로그인 화면에서 발송 전에 중단됐고, 로그인 후에만 위 1건을 발송했습니다. Teams 화면의 광고 테스트 카드 부재는 직접 보지 않았으며, Logic App이 호출되지 않은 점에서 이 메일로 인한 Teams 전송은 실행되지 않았다고 판단합니다. 테스트 Issue #927은 검증 후 휴지통으로 이동했으며 영구 파기는 하지 않았습니다. 기존 다른 Issue와 Gmail 원문은 자동 수정되지 않으며 이미지 표시 기능은 이번 범위 밖입니다.
- 보안 정리: 실행 이력 조회 중 생성된 서명 URL 포함 가능성이 있는 로컬 임시 출력 두 파일을 삭제하고 부재를 확인했습니다. 서명 값은 이 문서에 기록하지 않습니다.
- 제한: 적용 전에는 Azure 운영 정의가 `<pre>`를 사용했고 백업과 일치했습니다. 적용 후에는 설명이 `<br/>`를 사용하는 준비본과 운영 정의 전체가 일치합니다. 실제 비광고 메일로 Gmail → Apps Script → Logic App → ADO Issue → Teams 카드 표시까지 확인했습니다. 기존 Issue 소급 변경은 수행하지 않았습니다.

## 공식 참고

- [Standard 워크플로 디자이너의 Code 보기 (Microsoft Learn)](https://learn.microsoft.com/azure/logic-apps/designer-overview#switch-between-designer,-code,-and-run-history-views)
- [Logic Apps 워크플로 관리 (Microsoft Learn)](https://learn.microsoft.com/azure/logic-apps/manage-logic-apps-with-azure-portal)