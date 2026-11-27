const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const script = fs.readFileSync(path.join(root, 'scripts', 'gmail-trigger.gs'), 'utf8');

function createScriptContext(overrides = {}) {
  const context = vm.createContext({ ...overrides });
  vm.runInContext(script, context);
  return context;
}

test('excludes both common advertisement prefixes, but not unrelated alerts', () => {
  const context = createScriptContext();
  assert.equal(context.isExcludedSubject('[광고] 안내'), true);
  assert.equal(context.isExcludedSubject('(광고) Microsoft Copilot 행사'), true);
  assert.equal(context.isExcludedSubject('Action required: Azure Key Vault API retirement'), false);
  assert.equal(context.isExcludedSubject('Microsoft account security info'), false);
});

test('only removes leading lines identical to the subject', () => {
  const context = createScriptContext();
  const title = 'Review and update your AI Skills Navigator profile';
  assert.equal(context.removeRepeatedSubjectLines(title, `${title}\r\n${title}\r\n\r\nPlease review your profile.`), 'Please review your profile.');
  assert.equal(context.removeRepeatedSubjectLines(title, `Other information\n${title}`), `Other information\n${title}`);
  assert.equal(context.removeRepeatedSubjectLines(title, title), title);
  assert.equal(context.removeRepeatedSubjectLines(title, `\r\nOther information\r\n${title}`), `\r\nOther information\r\n${title}`);
  assert.equal(context.removeRepeatedSubjectLines('', '\r\nOther information'), '\r\nOther information');
});

test('sends a plain-text payload without losing unrelated text', () => {
  let sent;
  const context = createScriptContext({
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'https://example.invalid/callback' }) },
    UrlFetchApp: {
      fetch: (_url, options) => {
        sent = JSON.parse(options.payload);
        return { getResponseCode: () => 200 };
      }
    }
  });
  const message = {
    getId: () => 'sample-id',
    getSubject: () => 'Subject',
    getPlainBody: () => 'Subject\n\nLine <one> & two\nSecond line',
    getFrom: () => 'Sender <sender@example.invalid>',
    getDate: () => new Date('2026-11-26T00:00:00Z')
  };
  assert.equal(context.sendToLogicApp(message).success, true);
  assert.equal(sent.body, 'Line <one> & two\nSecond line');
  assert.equal(sent.subject, 'Subject');
});

test('description escapes HTML before inserting line breaks and does not embed images', () => {
  const workflow = JSON.parse(fs.readFileSync(path.join(root, 'src', 'Email2ADO-Workflow', 'Email2ADO-HTTP', 'workflow.json'), 'utf8'));
  const actions = workflow.definition.actions.Scope_Core_Processing.actions;
  const description = actions.Create_ADO_WorkItem_HTTP.inputs.body.find(entry => entry.path === '/fields/System.Description').value;
  assert.equal(description.includes('<pre>'), false);
  assert.equal(description.includes('<h3>본문</h3><p>'), true);
  assert.equal(description.includes("variables('Body'), '&', '&amp;'"), true);
  assert.equal(description.includes("decodeUriComponent('%0A'), '<br/>'"), true);
  assert.equal(description.includes('<img'), false);
});