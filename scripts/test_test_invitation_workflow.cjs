// Runs WF_13 node by node against a fake backend. No n8n, no network, no mail.
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  vm = require('node:vm');
const wf = JSON.parse(
  fs.readFileSync(
    path.join(__dirname, '../n8n/workflows/WF_13_test_invitation.json'),
    'utf8',
  ),
);
const id = '11111111-1111-4111-8111-111111111111';
const context = {
  claimed: true,
  noticeId: id,
  token: 'token-of-this-request',
  kind: 'OPENED',
  candidateName: '<b>An</b>',
  candidateEmail: 'an@ung-vien.test',
  jobTitle: 'Backend\r\nBcc: x@x.test',
  opensAt: '2026-12-25T17:00:00.000Z',
  closesAt: '2026-12-28T16:59:59.999Z',
  durationMinutes: 30,
  questionCount: 20,
  cameraRequired: true,
  trackingUrl: 'https://example.test/theo-doi-ho-so#a/b.c',
};

/** Follows the connections like n8n does, with fake HTTP and SMTP. */
async function run({ claim = context, smtp, body, headers } = {}) {
  const seen = { http: [], mail: [], reply: null };
  const outputs = {};
  const input = {
    headers: headers ?? { 'x-api-key': 'k' },
    body: body ?? { noticeId: id, token: context.token },
  };
  const scope = ($json) => ({
    $json,
    $: (name) => ({ first: () => ({ json: outputs[name] }) }),
  });
  const evaluate = (text, $json) => {
    if (!text.startsWith('=')) return text;
    const whole = /^=\{\{([\s\S]*)\}\}$/.exec(text);
    const js = (code) => vm.runInNewContext('(' + code + ')', scope($json));
    return whole && !whole[1].includes('}}')
      ? js(whole[1])
      : text.slice(1).replace(/\{\{([\s\S]*?)\}\}/g, (_, code) => js(code));
  };
  const step = async (name, $json) => {
    const node = wf.nodes.find((n) => n.name === name);
    const p = node.parameters;
    let out = $json;
    let port = 0;
    switch (node.type.split('.').pop()) {
      case 'webhook':
        break;
      case 'code':
        try {
          out = (
            await vm.runInNewContext(
              '(async()=>{' + p.jsCode + '})()',
              scope($json),
            )
          )[0].json;
        } catch (error) {
          if (node.onError !== 'continueErrorOutput') throw error;
          port = 1;
          out = { error: String(error) };
        }
        break;
      case 'if':
        port = evaluate(p.conditions.conditions[0].leftValue, $json) === true ? 0 : 1;
        break;
      case 'httpRequest': {
        const call = {
          url: evaluate(p.url, $json),
          key: evaluate(p.headerParameters.parameters[0].value, $json),
          body: evaluate(p.jsonBody, $json),
        };
        seen.http.push(call);
        if (call.url.endsWith('/claim')) {
          if (claim instanceof Error) port = 1;
          out = claim;
        }
        break;
      }
      case 'emailSend':
        seen.mail.push({
          from: p.fromEmail,
          to: evaluate(p.toEmail, $json),
          subject: evaluate(p.subject, $json),
          html: evaluate(p.html, $json),
        });
        out = smtp ?? { accepted: [claim.candidateEmail], rejected: [] };
        break;
      case 'respondToWebhook':
        seen.reply = {
          code: p.options.responseCode,
          body: evaluate(p.responseBody, $json),
        };
        break;
      default:
        throw new Error('Unexpected node ' + node.type);
    }
    outputs[name] = out;
    for (const { node: next } of wf.connections[name]?.main[port] ?? [])
      await step(next, out);
  };
  await step('Receive Test Notice', input);
  return JSON.parse(JSON.stringify(seen));
}

test('is off, needs a key and reuses the WF_10 mail account', () => {
  assert.equal(wf.active, false);
  const node = (type) => wf.nodes.find((n) => n.type.endsWith(type));
  assert.equal(node('.webhook').parameters.authentication, 'headerAuth');
  const wf10 = JSON.parse(
    fs.readFileSync(
      path.join(__dirname, '../n8n/workflows/WF_10_cert_expiration_alert.json'),
      'utf8',
    ),
  ).nodes.find((n) => n.type.endsWith('.emailSend'));
  assert.deepEqual(node('.emailSend').credentials, wf10.credentials);
  assert.equal(
    node('.emailSend').parameters.fromEmail,
    wf10.parameters.fromEmail,
  );
  assert.ok(!/localhost|127\.0\.0\.1/.test(JSON.stringify(wf)));
  const names = new Set(wf.nodes.map((n) => n.name));
  assert.equal(names.size, wf.nodes.length);
  assert.equal(new Set(wf.nodes.map((n) => n.id)).size, wf.nodes.length);
  const reached = new Set(['Receive Test Notice']);
  for (const [from, { main }] of Object.entries(wf.connections)) {
    assert.ok(names.has(from));
    for (const edge of main.flat()) {
      assert.ok(names.has(edge.node));
      reached.add(edge.node);
    }
  }
  assert.deepEqual(reached, names);
});

test('claims, sends once and reports the real result', async () => {
  const { http, mail, reply } = await run();
  assert.equal(reply.code, 202);
  assert.deepEqual(
    http.map((h) => new URL(h.url).pathname),
    [`/assessment/notices/${id}/claim`, `/assessment/notices/${id}/result`],
  );
  assert.ok(http.every((h) => h.key === 'k' && h.body.token === context.token));
  assert.equal(http[1].body.status, 'SENT');
  assert.equal(mail.length, 1);
  assert.equal(mail[0].to, context.candidateEmail);
  assert.ok(!/[\r\n]/.test(mail[0].subject));
  assert.ok(mail[0].html.includes('&lt;b&gt;An&lt;/b&gt;'));
  assert.ok(mail[0].html.includes('00:00 ngày 26/12/2026'));
  assert.ok(mail[0].html.includes('23:59 ngày 28/12/2026'));
  assert.ok(mail[0].html.includes(context.trackingUrl));
});

test('has a different text for each kind', async () => {
  const subjects = [];
  for (const kind of ['SCHEDULED', 'OPENED', 'CLOSING'])
    subjects.push((await run({ claim: { ...context, kind } })).mail[0].subject);
  assert.equal(new Set(subjects).size, 3);
  const free = await run({ claim: { ...context, cameraRequired: false } });
  assert.ok(!free.mail[0].html.includes('có camera'));
});

test('sends nothing for a repeated, refused or malformed request', async () => {
  const repeated = await run({ claim: { claimed: false } });
  assert.deepEqual([repeated.reply.code, repeated.mail.length], [200, 0]);
  const refused = await run({ claim: new Error('401') });
  assert.deepEqual([refused.reply.code, refused.mail.length], [503, 0]);
  for (const bad of [
    { body: { noticeId: '../x', token: context.token } },
    { body: { noticeId: id } },
    { headers: {} },
  ]) {
    const { reply, http } = await run(bad);
    assert.deepEqual([reply.code, http.length], [400, 0]);
  }
});

test('never calls an unclear outcome sent', async () => {
  for (const [smtp, status] of [
    [{ error: 'Invalid login: EAUTH' }, 'FAILED'],
    [{ accepted: [], rejected: [context.candidateEmail] }, 'FAILED'],
    [{ error: 'Connection timeout' }, 'UNKNOWN'],
    [{}, 'UNKNOWN'],
  ])
    assert.equal((await run({ smtp })).http[1].body.status, status);
  const broken = await run({ claim: { ...context, kind: 'OTHER' } });
  assert.equal(broken.mail.length, 0);
  assert.equal(broken.http[1].body.status, 'FAILED');
});

test('mails to candidates carry no n8n line and keep the calendar file', () => {
  const files = [
    'n8n/workflows/WF_13_test_invitation.json',
    ...['n8n/workflows/', 'workflows/'].flatMap((folder) => [
      folder + 'WF_05_interview_scheduler.json',
      folder + 'WF_06_rejection_notification.json',
    ]),
  ];
  for (const file of files) {
    const { nodes } = JSON.parse(
      fs.readFileSync(path.join(__dirname, '..', file), 'utf8'),
    );
    const mails = nodes.filter((n) => n.type.endsWith('.emailSend'));
    assert.equal(mails.length, 1, file);
    assert.deepEqual(
      mails[0].parameters.options,
      {
        ...(file.includes('WF_05') && { attachments: 'calendar' }),
        appendAttribution: false,
      },
      file,
    );
  }
});

test('the first mail thanks and warns, and only when the backend says so', async () => {
  const html = async (extra) =>
    (await run({ claim: { ...context, ...extra } })).mail[0];
  const first = await html({ firstMail: true, autoClose: true });
  assert.match(first.subject, /Cảm ơn Anh\/Chị đã ứng tuyển/);
  assert.match(first.html, /tự động đóng/);
  assert.match(first.html, /trước <strong>23:59 ngày 28\/12\/2026/);
  assert.ok(first.html.includes(context.trackingUrl));
  // An older backend sends neither field.
  const plain = await html({});
  assert.doesNotMatch(plain.html, /tự động đóng|Cảm ơn/);
  const closing = await html({ kind: 'CLOSING', autoClose: true });
  assert.match(closing.html, /tự động đóng/);
});

test('the closing notice has the reason and no way into the test', async () => {
  const { mail, http } = await run({
    claim: { ...context, kind: 'EXPIRED', autoClose: true },
  });
  assert.equal(mail.length, 1);
  assert.equal(http[1].body.status, 'SENT');
  assert.match(mail[0].subject, /Hồ sơ ứng tuyển đã đóng/);
  assert.match(mail[0].html, /đóng lúc <strong>23:59 ngày 28\/12\/2026/);
  assert.match(mail[0].html, /trả lời thư này/);
  assert.doesNotMatch(mail[0].html, /<a |Vào trang thi|sẽ tự động đóng/);
});

test('a kind it does not know ends as failed with nothing sent', async () => {
  const { mail, http } = await run({ claim: { ...context, kind: 'NEW' } });
  assert.equal(mail.length, 0);
  assert.equal(http[1].body.status, 'FAILED');
});
