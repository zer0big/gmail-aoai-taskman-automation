/**
 * ============================================================================
 * Gmail → Email2ADO-HTTP 자동 연동 스크립트
 * ============================================================================
 * 
 * 목적: Gmail에서 새 이메일 수신 시 Email2ADO-HTTP Logic App 워크플로우 호출
 * 버전: 1.6.3 (저장소 준비본; 운영 반영 여부는 별도 확인)
 * 수정일: 2026-11-28
 * 변경: 실행 중첩 방지, 시간/HTTP 상한, 안전한 단계 로그 및 레이블 전환 순서
 * 작성일: 2026-01-31
 * 
 * 📚 초기 설정 방법:
 * 1. Google Apps Script (https://script.google.com) 접속
 * 2. 새 프로젝트 생성
 * 3. 이 코드 붙여넣기
 * 4. 🔐 setWebhookUrl() 함수 실행하여 URL 설정 (최초 1회)
 * 5. processNewEmails 함수에 트리거 설정 (5분 간격 권장)
 * 
 * 🔐 보안:
 * - Webhook URL은 Script Properties에 저장됨 (접근 권한 제한 필요)
 * - 코드에 민감 정보 하드코딩 금지
 * 
 * 📌 주의사항:
 * - Gmail 레이블 "Email2ADO" 생성 필요
 * - 성공 처리된 이메일만 "Email2ADO/Processed" 레이블로 이동
 * - 전송 실패 이메일은 "Email2ADO" 레이블을 유지하여 다음 실행에서 재시도
 * ============================================================================
 */

// ============================================================================
// 🔧 설정
// ============================================================================

/**
 * 처리할 Gmail 레이블
 * 이 레이블이 있는 이메일만 처리됨
 */
const SOURCE_LABEL = "Email2ADO";

/**
 * 처리 완료 후 이동할 레이블
 */
const PROCESSED_LABEL = "Email2ADO/Processed";

/**
 * 제외할 발신자 도메인 목록
 * 이 도메인에서 발송된 이메일은 처리하지 않고 건너뜀
 */
const EXCLUDED_DOMAINS = [
  "linkedin.com",
  "e.linkedin.com",
  "linkedin.mktgcenter.com"
];

/**
 * 제외할 특정 발신자 이메일 주소 목록
 * 이 주소에서 발송된 이메일은 처리하지 않고 건너뜀
 */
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

/**
 * 제외할 이메일 제목 키워드 목록
 * 제목에 이 키워드가 포함된 이메일은 처리하지 않고 건너뜀
 */
const EXCLUDED_SUBJECT_KEYWORDS = [
  "[광고]",
  "(광고)",
  "Your weekly PIM digest",
  "CONGRATULATIONS"
];

/**
 * 광고성 메일 검토 목록 검색 조건 및 1회 조회 최대 스레드 수
 * 검토 목록은 받은편지함과 보관된 프로모션 메일을 포함하며,
 * 스팸함과 휴지통은 제외합니다.
 */
const PROMOTION_REVIEW_QUERY = "category:promotions -in:trash -in:spam";
const PROMOTION_REVIEW_MAX_THREADS = 200;

/**
 * 중복 처리 방지를 위한 Script Properties 키
 */
const PROCESSED_IDS_KEY = 'PROCESSED_MESSAGE_IDS';

/**
 * 중복 처리 방지를 위한 최대 보관 기간 (밀리초, 7일)
 */
const DEDUP_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

// Apps Script 실행 제한(6분) 전에 다음 주기로 안전하게 넘깁니다.
const PROCESSING_BUDGET_MS = 4 * 60 * 1000;
const WEBHOOK_TIMEOUT_SECONDS = 60;

/**
 * Webhook URL을 Script Properties에서 가져옴
 * @returns {string} Webhook URL
 */
function getWebhookUrl() {
  const url = PropertiesService.getScriptProperties().getProperty('WEBHOOK_URL');
  if (!url) {
    throw new Error('❌ WEBHOOK_URL이 설정되지 않았습니다. setWebhookUrl() 함수를 먼저 실행하세요.');
  }
  return url;
}

/**
 * 🔐 Webhook URL 설정 (최초 1회 실행 필요)
 * 
 * 사용법:
 * 1. Apps Script 에디터에서 이 함수 선택
 * 2. 실행 버튼 클릭
 * 3. 프롬프트에 Logic App Workflow URL 입력
 */
function setWebhookUrl() {
  const ui = SpreadsheetApp.getUi ? SpreadsheetApp.getUi() : null;
  
  // 프롬프트가 없는 환경(standalone script)에서는 Logger로 안내
  if (!ui) {
    Logger.log('========================================');
    Logger.log('🔐 Webhook URL 설정 방법:');
    Logger.log('1. File > Project properties > Script properties');
    Logger.log('2. Add property: WEBHOOK_URL');
    Logger.log('3. Value: Azure Logic App Workflow URL (트리거 URL)');
    Logger.log('========================================');
    Logger.log('');
    Logger.log('또는 아래 코드를 직접 실행:');
    Logger.log('PropertiesService.getScriptProperties().setProperty("WEBHOOK_URL", "YOUR_URL_HERE");');
    return;
  }
  
  const result = ui.prompt(
    'Webhook URL 설정',
    'Email2ADO-HTTP Logic App Workflow URL을 입력하세요:',
    ui.ButtonSet.OK_CANCEL
  );
  
  if (result.getSelectedButton() === ui.Button.OK) {
    const url = result.getResponseText().trim();
    if (url) {
      PropertiesService.getScriptProperties().setProperty('WEBHOOK_URL', url);
      ui.alert('✅ Webhook URL이 안전하게 저장되었습니다.');
    }
  }
}

/**
 * 현재 설정된 URL 확인 (마스킹 처리)
 */
function checkWebhookUrl() {
  try {
    getWebhookUrl();
    Logger.log('✅ Webhook URL 설정됨 (값은 출력하지 않음)');
  } catch (e) {
    Logger.log('❌ Webhook URL 미설정 또는 확인 실패');
  }
}

// ============================================================================
// 📧 메인 함수
// ============================================================================

/**
 * 광고성 메일 후보의 메타데이터만 실행 로그에 출력합니다.
 * Gmail 메일이나 레이블을 변경하지 않으며, 본문은 읽지 않습니다.
 * Apps Script 에디터에서 수동 실행 후 실행 로그를 확인하세요.
 */
function listPromotionalEmailCandidates() {
  const threads = GmailApp.search(
    PROMOTION_REVIEW_QUERY,
    0,
    PROMOTION_REVIEW_MAX_THREADS
  );

  Logger.log(`검색 조건: ${PROMOTION_REVIEW_QUERY}`);
  Logger.log(`조회된 대화 수: ${threads.length}`);

  if (threads.length === 0) {
    Logger.log("검토할 프로모션 메일 후보가 없습니다.");
    return;
  }

  threads.forEach((thread, index) => {
    const messages = thread.getMessages();
    const message = messages[0];

    Logger.log(JSON.stringify({
      number: index + 1,
      receivedAt: Utilities.formatDate(
        message.getDate(),
        Session.getScriptTimeZone(),
        "yyyy-MM-dd HH:mm:ss"
      ),
      from: message.getFrom(),
      subject: message.getSubject(),
      messagesInThread: messages.length
    }));
  });

  if (threads.length === PROMOTION_REVIEW_MAX_THREADS) {
    Logger.log(
      `조회 상한 ${PROMOTION_REVIEW_MAX_THREADS}개에 도달했습니다. ` +
      "결과가 더 있을 수 있으니 상한을 높여 다시 실행하세요."
    );
  }

  Logger.log("읽기 전용 목록입니다. 메일 이동, 삭제, 스팸 신고는 하지 않았습니다.");
}

/**
 * 새 이메일 처리 (트리거로 실행)
 * 설정: Edit > Current project's triggers > Add Trigger
 *       - Function: processNewEmails
 *       - Event source: Time-driven
 *       - Type: Minutes timer
 *       - Interval: Every 5 minutes
 */
function processNewEmails() {
  const startedAt = Date.now();
  let stage = 'lock';
  let lock;
  let hasLock = false;
  try {
    // 이전 실행이 지연되어 다음 5분 트리거와 겹쳐도 같은 메일을 동시에 보내지 않습니다.
    lock = LockService.getScriptLock();
    if (!lock.tryLock(1000)) {
      Logger.log('처리 건너뜀: 이전 실행 진행 중');
      return;
    }
    hasLock = true;
    stage = 'source-label';
    // 소스 레이블 확인/생성
    let sourceLabel = GmailApp.getUserLabelByName(SOURCE_LABEL);
    if (!sourceLabel) {
      sourceLabel = GmailApp.createLabel(SOURCE_LABEL);
      Logger.log(`레이블 생성됨: ${SOURCE_LABEL}`);
    }
    
    // 처리 완료 레이블 확인/생성
    stage = 'processed-label';
    let processedLabel = GmailApp.getUserLabelByName(PROCESSED_LABEL);
    if (!processedLabel) {
      processedLabel = GmailApp.createLabel(PROCESSED_LABEL);
      Logger.log(`레이블 생성됨: ${PROCESSED_LABEL}`);
    }
    
    // 소스 레이블의 스레드 가져오기
    stage = 'list-threads';
    const threads = sourceLabel.getThreads(0, 10); // 최대 10개씩 처리
    
    if (threads.length === 0) {
      Logger.log("처리할 새 이메일 없음");
      return;
    }
    
    Logger.log(`처리할 이메일 스레드: ${threads.length}개`);
    
    for (let threadIndex = 0; threadIndex < threads.length; threadIndex++) {
      if (Date.now() - startedAt >= PROCESSING_BUDGET_MS) {
        Logger.log('처리 시간 예산 도달: 남은 대화는 다음 실행에서 재시도');
        return;
      }
      const thread = threads[threadIndex];
      stage = 'list-messages';
      const messages = thread.getMessages();
      let retryNeeded = false;
      
      for (let messageIndex = 0; messageIndex < messages.length; messageIndex++) {
        if (Date.now() - startedAt >= PROCESSING_BUDGET_MS) {
          Logger.log('처리 시간 예산 도달: 현재 대화의 원본 레이블 유지');
          return;
        }
        const message = messages[messageIndex];
        stage = 'dedup-check';
        // 이미 읽은 메시지는 건너뛰기 (선택적)
        // if (message.isRead()) continue;
        
        // 중복 처리 방지 체크
        const msgId = message.getId();
        if (isAlreadyProcessed(msgId)) {
          Logger.log(`중복 메시지 건너뛰기: 대화 ${threadIndex + 1}, 메시지 ${messageIndex + 1}`);
          continue;
        }
        
        // 제외 발신자 필터링 (도메인 + 주소)
        stage = 'filter-sender';
        const sender = message.getFrom();
        if (isExcludedSender(sender)) {
          Logger.log(`제외 발신자 건너뛰기: 대화 ${threadIndex + 1}, 메시지 ${messageIndex + 1}`);
          continue;
        }
        
        // 제외 제목 키워드 필터링
        stage = 'filter-subject';
        const subject = message.getSubject();
        if (isExcludedSubject(subject)) {
          Logger.log(`제외 제목 건너뛰기: 대화 ${threadIndex + 1}, 메시지 ${messageIndex + 1}`);
          continue;
        }
        try {
          stage = 'send-webhook';
          Logger.log(`전송 시작: 대화 ${threadIndex + 1}, 메시지 ${messageIndex + 1}`);
          const result = sendToLogicApp(message);
          
          if (result.success) {
            stage = 'save-dedup';
            markAsProcessed(msgId);
            Logger.log(`전송 완료: 대화 ${threadIndex + 1}, 메시지 ${messageIndex + 1}`);
          } else {
            Logger.log(`전송 실패: 대화 ${threadIndex + 1}, 메시지 ${messageIndex + 1} - ${result.error}`);
            retryNeeded = true;
          }
        } catch (e) {
          Logger.log(`처리 예외: ${stage}, 대화 ${threadIndex + 1}, 메시지 ${messageIndex + 1} (상세 비공개)`);
          retryNeeded = true;
        }
      }

      if (retryNeeded) {
        Logger.log(`실패한 메일이 있어 원본 레이블 유지: 대화 ${threadIndex + 1}`);
        continue;
      }

      // 중복 또는 제외 대상으로 정상 건너뛴 경우와 모든 전송이 성공한 경우에만 완료 처리
      stage = 'add-processed-label';
      thread.addLabel(processedLabel);
      stage = 'remove-source-label';
      thread.removeLabel(sourceLabel);
    }
    
    Logger.log("이메일 처리 완료");
    
  } catch (e) {
    Logger.log(`이메일 처리 오류: ${stage} (상세 비공개)`);
    // 실패를 '완료됨'으로 표시하지 않고 트리거 알림에서 안전한 단계명만 확인합니다.
    throw new Error(`Email2ADO 처리 중단: ${stage} (상세 비공개)`);
  } finally {
    if (hasLock) lock.releaseLock();
  }
}

// ============================================================================
// 🔍 제외 필터 + 🔗 Logic App 호출
// ============================================================================

/**
 * 제외 대상 발신자인지 확인 (도메인 또는 특정 주소)
 * @param {string} from - 발신자 정보
 * @returns {boolean} 제외 대상이면 true
 */
function isExcludedSender(from) {
  const emailMatch = from.match(/<(.+)>/);
  const senderEmail = (emailMatch ? emailMatch[1] : from).toLowerCase();
  
  // 도메인 기반 제외 체크
  const domainExcluded = EXCLUDED_DOMAINS.some(domain => senderEmail.endsWith('@' + domain) || senderEmail.endsWith('.' + domain));
  if (domainExcluded) return true;
  
  // 특정 발신자 주소 제외 체크
  return EXCLUDED_SENDERS.some(addr => senderEmail === addr.toLowerCase());
}

/**
 * 제외 대상 제목인지 확인 (키워드 포함 여부)
 * @param {string} subject - 이메일 제목
 * @returns {boolean} 제외 대상이면 true
 */
function isExcludedSubject(subject) {
  if (!subject) return false;
  const subjectLower = subject.toLowerCase();
  return EXCLUDED_SUBJECT_KEYWORDS.some(keyword => subjectLower.includes(keyword.toLowerCase()));
}

/**
 * 제목과 완전히 같은 본문 첫 줄만 제거합니다. 다른 내용은 변경하지 않습니다.
 * 본문 전체가 제목의 반복뿐이라면 빈 설명 대신 원래 첫 줄을 남깁니다.
 */
function removeRepeatedSubjectLines(subject, body) {
  const originalBody = String(body || '');
  const lines = originalBody.replace(/\r\n?/g, '\n').split('\n');
  const normalizedSubject = String(subject || '').trim().replace(/\s+/g, ' ');
  if (!normalizedSubject) return originalBody;

  let first = 0;
  while (first < lines.length && !lines[first].trim()) first++;
  const originalFirst = first;
  while (first < lines.length && lines[first].trim().replace(/\s+/g, ' ') === normalizedSubject) {
    first++;
    while (first < lines.length && !lines[first].trim()) first++;
  }
  if (first === originalFirst) return originalBody;
  const remainder = lines.slice(first).join('\n').trim();
  return remainder || originalBody;
}

// ============================================================================
// 🔄 중복 방지
// ============================================================================

/**
 * 이미 처리된 메시지인지 확인
 * @param {string} messageId - Gmail 메시지 ID
 * @returns {boolean} 이미 처리된 경우 true
 */
function isAlreadyProcessed(messageId) {
  const processed = getProcessedIds();
  return processed.some(entry => entry.id === messageId);
}

/**
 * 처리된 메시지 ID 기록
 * @param {string} messageId - Gmail 메시지 ID
 */
function markAsProcessed(messageId) {
  const processed = getProcessedIds();
  processed.push({ id: messageId, ts: Date.now() });
  saveProcessedIds(processed);
}

/**
 * 처리된 메시지 ID 목록 가져오기 (만료된 항목 자동 정리)
 * @returns {Array<{id: string, ts: number}>}
 */
function getProcessedIds() {
  const props = PropertiesService.getScriptProperties();
  const raw = props.getProperty(PROCESSED_IDS_KEY);
  if (!raw) return [];
  
  try {
    const entries = JSON.parse(raw);
    const cutoff = Date.now() - DEDUP_RETENTION_MS;
    return entries.filter(e => e.ts > cutoff);
  } catch (e) {
    Logger.log('처리 ID 파싱 오류, 초기화 (상세 비공개)');
    return [];
  }
}

/**
 * 처리된 메시지 ID 목록 저장
 * @param {Array<{id: string, ts: number}>} entries
 */
function saveProcessedIds(entries) {
  const props = PropertiesService.getScriptProperties();
  props.setProperty(PROCESSED_IDS_KEY, JSON.stringify(entries));
}

/**
 * Email2ADO-HTTP Logic App에 이메일 데이터 전송
 * @param {GmailMessage} message - Gmail 메시지 객체
 * @returns {Object} 처리 결과 {success: boolean, error?: string}
 */
function sendToLogicApp(message) {
  const messageId = message.getId();
  const subject = message.getSubject();
  const body = removeRepeatedSubjectLines(subject, message.getPlainBody());
  const from = message.getFrom();
  const receivedTime = message.getDate();
  
  // 발신자 이메일 추출
  const emailMatch = from.match(/<(.+)>/);
  const senderEmail = emailMatch ? emailMatch[1] : from;
  
  // Logic App 요청 페이로드
  const payload = {
    messageId: `gmail-${messageId}`,
    subject: subject,
    body: body.substring(0, 5000), // 본문 길이 제한 (5000자)
    from: senderEmail,
    receivedDateTime: receivedTime.toISOString(),
    source: "Gmail-AppsScript"
  };
  
  const options = {
    method: "POST",
    contentType: "application/json",
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
    timeoutSeconds: WEBHOOK_TIMEOUT_SECONDS,
    headers: {
      "User-Agent": "Gmail-AppsScript/1.0"
    }
  };
  
  try {
    const webhookUrl = getWebhookUrl();
    const response = UrlFetchApp.fetch(webhookUrl, options);
    const statusCode = response.getResponseCode();
    
    if (statusCode >= 200 && statusCode < 300) {
      return { success: true };
    } else {
      return { 
        success: false, 
        error: `HTTP ${statusCode} (응답 본문 비공개)`
      };
    }
  } catch (e) {
    return { success: false, error: '전송 예외 (상세 내용 비공개)' };
  }
}

// ============================================================================
// 🧪 테스트 함수
// ============================================================================

/**
 * 수동 테스트용 함수
 * Apps Script 에디터에서 직접 실행하여 테스트
 */
function testWebhook() {
  const testPayload = {
    messageId: `test-${Date.now()}`,
    subject: "[Apps Script Test] Gmail 연동 테스트",
    body: "이 메시지는 Google Apps Script에서 전송된 테스트 메시지입니다.",
    from: "test@gmail.com",
    receivedDateTime: new Date().toISOString(),
    source: "Gmail-AppsScript-Test"
  };
  
  const options = {
    method: "POST",
    contentType: "application/json",
    payload: JSON.stringify(testPayload),
    muteHttpExceptions: true
  };
  
  try {
    const webhookUrl = getWebhookUrl();
    const response = UrlFetchApp.fetch(webhookUrl, options);
    Logger.log(`Status: ${response.getResponseCode()}`);
    Logger.log('Response body: 비공개');
  } catch (e) {
    Logger.log('Error: 전송 예외 (상세 내용 비공개)');
  }
}

/**
 * 레이블 생성 테스트
 */
function createLabels() {
  let sourceLabel = GmailApp.getUserLabelByName(SOURCE_LABEL);
  if (!sourceLabel) {
    sourceLabel = GmailApp.createLabel(SOURCE_LABEL);
    Logger.log(`✅ 레이블 생성: ${SOURCE_LABEL}`);
  } else {
    Logger.log(`ℹ️ 레이블 이미 존재: ${SOURCE_LABEL}`);
  }
  
  let processedLabel = GmailApp.getUserLabelByName(PROCESSED_LABEL);
  if (!processedLabel) {
    processedLabel = GmailApp.createLabel(PROCESSED_LABEL);
    Logger.log(`✅ 레이블 생성: ${PROCESSED_LABEL}`);
  } else {
    Logger.log(`ℹ️ 레이블 이미 존재: ${PROCESSED_LABEL}`);
  }
}
