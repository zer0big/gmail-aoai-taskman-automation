const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const script = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'gmail-trigger.gs'), 'utf8');

function fixture({ messages = [], httpStatus = 200, fetchError, lockGranted = true, elapsed = () => 0, labelError, listError } = {}) {
  const logs = [];
  const calls = [];
  const props = new Map([['WEBHOOK_URL', 'https://example.invalid/invoke?sig=secret']]);
  const source = { getThreads: () => {
    if (listError) throw listError;
    return messages.length ? [thread] : [];
  } };
  const processed = {};
  const thread = {
    getMessages: () => messages,
    addLabel: label => { calls.push('add'); assert.equal(label, processed); },
    removeLabel: label => {
      calls.push('remove');
      assert.equal(label, source);
      if (labelError) {
        const error = labelError;
        labelError = null;
        throw error;
      }
    }
  };
  const lock = { tryLock: () => lockGranted, releaseLock: () => calls.push('release') };
  const context = vm.createContext({
    Date: { now: elapsed },
    Logger: { log: value => logs.push(value) },
    LockService: { getScriptLock: () => lock },
    GmailApp: { getUserLabelByName: name => name === 'Email2ADO' ? source : processed },
    PropertiesService: { getScriptProperties: () => ({ getProperty: key => props.get(key), setProperty: (key, value) => props.set(key, value) }) },
    UrlFetchApp: { fetch: (_url, options) => {
      calls.push('fetch');
      assert.equal(options.timeoutSeconds, 60);
      if (fetchError) throw fetchError;
      return { getResponseCode: () => httpStatus };
    } }
  });
  vm.runInContext(script, context);
  return { context, calls, logs, props };
}

function message(id = 'id-1') {
  return {
    getId: () => id,
    getFrom: () => 'Secret Sender <secret@example.invalid>',
    getSubject: () => 'Private subject',
    getPlainBody: () => 'Private message body',
    getDate: () => new Date('2026-11-27T00:00:00Z')
  };
}

test('a successful delivery saves dedup and adds the processed label before removing source', () => {
  const f = fixture({ messages: [message()] });
  f.context.processNewEmails();
  assert.deepEqual(f.calls, ['fetch', 'add', 'remove', 'release']);
  assert.equal(JSON.parse(f.props.get('PROCESSED_MESSAGE_IDS'))[0].id, 'id-1');
  assert.doesNotMatch(f.logs.join(' '), /secret|Private|https:|sig=/i);
});

test('failed delivery retains source label and does not mark the message processed', () => {
  const f = fixture({ messages: [message()], fetchError: new Error('https://secret.invalid?sig=secret') });
  f.context.processNewEmails();
  assert.deepEqual(f.calls, ['fetch', 'release']);
  assert.equal(f.props.has('PROCESSED_MESSAGE_IDS'), false);
  assert.doesNotMatch(f.logs.join(' '), /secret|Private|https:|sig=/i);
});

test('HTTP 503 does not mark the message processed or remove its source label', () => {
  const f = fixture({ messages: [message()], httpStatus: 503 });
  f.context.processNewEmails();
  assert.deepEqual(f.calls, ['fetch', 'release']);
  assert.equal(f.props.has('PROCESSED_MESSAGE_IDS'), false);
  assert.match(f.logs.join(' '), /HTTP 503/);
});

test('overlapping execution skips polling without releasing a lock it does not own', () => {
  const f = fixture({ messages: [message()], lockGranted: false });
  f.context.processNewEmails();
  assert.deepEqual(f.calls, []);
});

test('time budget stops before sending and preserves source label for next trigger', () => {
  const f = fixture({ messages: [message()], elapsed: (() => { let n = 0; return () => (n++ ? 240000 : 0); })() });
  f.context.processNewEmails();
  assert.deepEqual(f.calls, ['release']);
});

test('label update error is reported with safe stage and source label remains', () => {
  const f = fixture({ messages: [message()], labelError: new Error('private data') });
  assert.throws(() => f.context.processNewEmails(), /remove-source-label/);
  assert.deepEqual(f.calls, ['fetch', 'add', 'remove', 'release']);
  assert.doesNotMatch(f.logs.join(' '), /private data|Private subject|secret/);
  f.context.processNewEmails();
  assert.deepEqual(f.calls, ['fetch', 'add', 'remove', 'release', 'add', 'remove', 'release']);
});

test('Gmail listing failure surfaces only the safe stage and releases lock', () => {
  const f = fixture({ listError: new Error('https://secret.invalid?sig=secret') });
  assert.throws(() => f.context.processNewEmails(), /list-threads/);
  assert.deepEqual(f.calls, ['release']);
  assert.doesNotMatch(f.logs.join(' '), /secret|sig=|https:/);
});