const test = require('node:test');
const assert = require('node:assert/strict');
const { sendPush } = require('./push.service');

test('sendPush returns false when push token is missing or invalid', async () => {
  assert.equal(await sendPush(null, 'Child'), false);
  assert.equal(await sendPush('', 'Child'), false);
  assert.equal(await sendPush('not-a-token', 'Child'), false);
  assert.equal(await sendPush(12345, 'Child'), false);
});
