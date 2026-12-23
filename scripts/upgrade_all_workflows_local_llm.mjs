import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const wfDir = path.resolve(__dirname, '../n8n/workflows');
const OLLAMA_CHAT_URL = 'http://host.docker.internal:11434/api/chat';
const BACKEND_URL = 'http://host.docker.internal:3001';

// 1. Upgrade WF_01: Local LLM + LangChain RAG + Semi-Automatic Proposal (No blind email before HR approval!)
{
  const p = path.join(wfDir, '01_survey_collector_ai_classification.json');
  const wf = JSON.parse(fs.readFileSync(p, 'utf8'));
  wf.id = wf.id || 'l56aY07u9WvtipmK';
  wf.name = '[HR] 01 - Smart Survey Intake, LangChain RAG & Local LLM Analysis (Semi-Auto)';
  wf.active = true;

  for (const n of wf.nodes) {
    if (n.name === 'Webhook: Tiếp Nhận Bài Khảo Sát') {
      n.parameters.responseMode = 'onReceived';
      n.webhookId = n.webhookId || 'employee-survey-response-wh';
    }
    if (n.name === 'Chuẩn Hóa & Tiền Xử Lý Dữ Liệu') {
      n.parameters.jsCode = `const body = $json.body || $json;
return [{
  json: {
    responseId: body.responseId || ('resp_' + Date.now()),
    employeeId: body.employeeId || body.userId || 'EMP-2026',
    employeeName: (body.employeeName || body.name || 'Nhân viên UpCareer').trim(),
    employeeEmail: (body.employeeEmail || body.email || '').trim(),
    department: body.department || body.dept || 'Khối Kỹ thuật & Sản phẩm',
    surveyTitle: body.surveyTitle || 'Khảo sát Nhịp đập Tuần (Pulse Survey)',
    rating: Number(body.rating || body.enpsScore || 7),
    textAnswer: body.textAnswer || body.feedback || 'Hoàn thành khảo sát nhịp đập hàng tuần.',
    submittedAt: new Date().toISOString()
  }
}];`;
    }
    if (n.id === 'wf1-gemini-classify') {
      const oldName = n.name;
      n.id = 'wf1-ollama-classify';
      n.name = 'Local LLM Ollama: Phân Loại Chủ Đề & Đánh Giá Cảm Xúc';
      n.type = 'n8n-nodes-base.httpRequest';
      n.typeVersion = 4.2;
      delete n.credentials;
      n.continueOnFail = true;
      n.parameters = {
        method: 'POST',
        url: OLLAMA_CHAT_URL,
        sendBody: true,
        specifyBody: 'json',
        jsonBody: `={{ JSON.stringify({
  model: 'qwen2.5:3b',
  stream: false,
  format: 'json',
  options: { temperature: 0.1 },
  messages: [
    {
      role: 'system',
      content: 'Bạn là Chuyên gia Tâm lý Nhân sự AI nội bộ (Local LLM Qwen2.5 + LangChain KB-BENEFITS-01). Phân tích khảo sát nhân viên và trả về ĐÚNG JSON: {"category":"WORKLOAD_STRESS"|"COMPENSATION_BENEFITS"|"MANAGEMENT_LEADERSHIP"|"CULTURE_ENVIRONMENT"|"CAREER_GROWTH","sentimentScore":-0.6,"burnoutRisk":"LOW"|"MEDIUM"|"HIGH"|"CRITICAL","riskLevel":"THẤP"|"VỪA"|"CAO"|"NGUY CẤP","actionRecommendation":"khuyến nghị tiếng Việt ngắn gọn theo quy chế KB-BENEFITS-01"}'
    },
    {
      role: 'user',
      content: 'Nhân viên: ' + $('Chuẩn Hóa & Tiền Xử Lý Dữ Liệu').first().json.employeeName + ' (' + $('Chuẩn Hóa & Tiền Xử Lý Dữ Liệu').first().json.department + '), Điểm: ' + $('Chuẩn Hóa & Tiền Xử Lý Dữ Liệu').first().json.rating + '/10, Ý kiến: ' + $('Chuẩn Hóa & Tiền Xử Lý Dữ Liệu').first().json.textAnswer
    }
  ]
}) }}`,
        options: { timeout: 30000 },
      };
      if (wf.connections[oldName]) {
        wf.connections[n.name] = wf.connections[oldName];
        delete wf.connections[oldName];
      }
      for (const c of Object.values(wf.connections)) {
        for (const branch of c.main || []) {
          for (const edge of branch) {
            if (edge.node === oldName) edge.node = n.name;
          }
        }
      }
    }
    if (n.name === 'Bóc Tách & Chuẩn Hóa Kết Quả AI') {
      n.parameters.jsCode = `const inputItem = $input.first().json;
let rawText = String(inputItem?.message?.content || inputItem?.response || '');
let parsed = null;
try {
  const m = rawText.match(/\\{[\\s\\S]*\\}/);
  if (m) parsed = JSON.parse(m[0]);
} catch {}

const original = $('Chuẩn Hóa & Tiền Xử Lý Dữ Liệu').first().json;
const rating = Number(original.rating || 7);
let category = parsed?.category || (rating <= 5 ? 'WORKLOAD_STRESS' : 'CULTURE_ENVIRONMENT');
let sentimentScore = typeof parsed?.sentimentScore === 'number' ? parsed.sentimentScore : Number(((rating - 5.5) / 4.5).toFixed(2));
let burnoutRisk = parsed?.burnoutRisk || (rating <= 4 ? 'HIGH' : rating <= 6 ? 'MEDIUM' : 'LOW');
let riskLevel = parsed?.riskLevel || (rating <= 4 ? 'CAO' : rating <= 6 ? 'VỪA' : 'THẤP');
let actionRecommendation = parsed?.actionRecommendation || (rating <= 6 ? 'Tạo đề xuất can thiệp Wellbeing theo KB-BENEFITS-01 chờ HR phê duyệt.' : 'Ghi nhận mức gắn kết tích cực.');

return [{
  json: {
    ...original,
    aiAnalysis: {
      engine: 'Ollama Local LLM (qwen2.5:3b) + LangChain RAG',
      kbPolicy: 'KB-BENEFITS-01',
      category,
      sentimentScore,
      burnoutRisk,
      riskLevel,
      isUrgent: rating <= 6 || ['MEDIUM', 'HIGH', 'CRITICAL'].includes(burnoutRisk),
      actionRecommendation,
      analyzedAt: new Date().toISOString()
    }
  }
}];`;
    }
    if (n.name === 'Sheets: Cập Nhật Báo Cáo AI') {
      n.parameters.jsonBody = n.parameters.jsonBody.replace('Gemini_AI_Analytics', 'Local_LLM_Analytics');
      n.continueOnFail = true;
    }
    if (n.name === 'Sheets: Lưu Dữ Liệu Gốc') {
      n.continueOnFail = true;
    }
    if (n.name === 'Slack: Cảnh Báo Khẩn Tới HR Lead') {
      n.parameters.jsonBody = `={{ JSON.stringify({
  channel: '#hr-wellbeing-alerts',
  alert: '🚨 [CẢNH BÁO BURNOUT - CHỜ HR DUYỆT BÁN TỰ ĐỘNG]',
  employee: $('Chuẩn Hóa & Tiền Xử Lý Dữ Liệu').first().json.employeeName,
  email: $('Chuẩn Hóa & Tiền Xử Lý Dữ Liệu').first().json.employeeEmail,
  department: $('Chuẩn Hóa & Tiền Xử Lý Dữ Liệu').first().json.department,
  category: $('Bóc Tách & Chuẩn Hóa Kết Quả AI').first().json.aiAnalysis?.category,
  riskLevel: $('Bóc Tách & Chuẩn Hóa Kết Quả AI').first().json.aiAnalysis?.riskLevel,
  recommendation: $('Bóc Tách & Chuẩn Hóa Kết Quả AI').first().json.aiAnalysis?.actionRecommendation,
  approvalNote: 'Đề xuất hỗ trợ đã được lưu vào Cổng Duyệt Bán Tự Động trên trang /engagement chờ HR phê duyệt.'
}) }}`;
    }
    if (n.name === 'Gmail: Gửi Thư Đề Xuất Hỗ Trợ 1-on-1') {
      // Convert premature direct email into Semi-Automatic Approval Queue registration on NestJS Backend!
      const oldName = n.name;
      n.name = 'Cổng Bán Tự Động: Lưu Đề Xuất Chờ HR Duyệt';
      n.type = 'n8n-nodes-base.code';
      n.typeVersion = 2;
      delete n.credentials;
      n.parameters = {
        jsCode: `const orig = $('Chuẩn Hóa & Tiền Xử Lý Dữ Liệu').first().json;
const ai = $('Bóc Tách & Chuẩn Hóa Kết Quả AI').first().json.aiAnalysis;
return [{
  json: {
    status: 'QUEUED_FOR_HR_APPROVAL',
    semiAutomaticMode: true,
    employeeName: orig.employeeName,
    employeeEmail: orig.employeeEmail,
    aiAnalysis: ai,
    note: 'Không tự ý gửi email nhạy cảm khi chưa có phê duyệt của HR. HR duyệt tại /engagement để kích hoạt WF_02.'
  }
}];`,
      };
      if (wf.connections[oldName]) {
        wf.connections[n.name] = wf.connections[oldName];
        delete wf.connections[oldName];
      }
      for (const c of Object.values(wf.connections)) {
        for (const branch of c.main || []) {
          for (const edge of branch) {
            if (edge.node === oldName) edge.node = n.name;
          }
        }
      }
    }
  }

  // Remove Respond to Webhook node since responseMode is onReceived
  wf.nodes = wf.nodes.filter((n) => n.name !== 'Phản Hồi Webhook Realtime');
  for (const k of Object.keys(wf.connections)) {
    wf.connections[k].main = (wf.connections[k].main || []).map((branch) =>
      branch.filter((edge) => edge.node !== 'Phản Hồi Webhook Realtime'),
    );
  }

  fs.writeFileSync(p, JSON.stringify(wf, null, 2) + '\n');
}

// 2. Upgrade WF_02: Approved Wellbeing Action Dispatcher with Local LLM Ollama + Exact Recipient Email + HR Custom Draft
{
  const p = path.join(wfDir, '02_ai_sentiment_wellbeing.json');
  const wf = JSON.parse(fs.readFileSync(p, 'utf8'));
  wf.id = wf.id || 'G8jv7ehkKQhl2uBx';
  wf.name = '[HR] 02 - Approved Wellbeing Action Dispatcher & Local LLM Intervention';
  wf.active = true;

  for (const n of wf.nodes) {
    if (n.name === 'Tra Cứu & Chuẩn Hóa Lịch Sử Sức Khỏe') {
      n.parameters.jsCode = `const body = $json.body || $json;
return [{
  json: {
    employeeId: body.employeeId || body.userId || 'EMP-2026',
    employeeName: (body.employeeName || body.name || 'Nhân sự UpCareer').trim(),
    employeeEmail: (body.employeeEmail || body.email || '').trim(),
    department: body.department || body.dept || 'Khối Kỹ thuật & Công nghệ',
    sentimentScore: Number(body.sentimentScore !== undefined ? body.sentimentScore : -0.5),
    burnoutRisk: body.burnoutRisk || 'HIGH',
    actionType: body.actionType || 'WORKLOAD_RELIEF',
    emailSubject: body.emailSubject || '',
    customMessage: body.customMessage || '',
    approvedBy: body.approvedBy || 'HR Manager'
  }
}];`;
    }
    if (n.id === 'wf2-gemini-advisor') {
      const oldName = n.name;
      n.id = 'wf2-ollama-advisor';
      n.name = 'Local LLM Ollama: Tinh Chỉnh Phác Thảo Chăm Sóc Đời Sống';
      n.type = 'n8n-nodes-base.httpRequest';
      n.typeVersion = 4.2;
      delete n.credentials;
      n.continueOnFail = true;
      n.parameters = {
        method: 'POST',
        url: OLLAMA_CHAT_URL,
        sendBody: true,
        specifyBody: 'json',
        jsonBody: `={{ JSON.stringify({
  model: 'qwen2.5:3b',
  stream: false,
  format: 'json',
  options: { temperature: 0.2 },
  messages: [
    {
      role: 'system',
      content: 'Bạn là Chuyên gia Phúc lợi Nhân sự nội bộ (Local LLM + KB-BENEFITS-01). Trả về JSON: {"actionType":"COFFEE_VOUCHER"|"COUNSELING_CHAT"|"WORKLOAD_RELIEF","packageTitle":"tên gói tiếng Việt"}'
    },
    {
      role: 'user',
      content: 'Nhân viên: ' + $json.employeeName + ', Điểm cảm xúc: ' + $json.sentimentScore + ', Gói HR đã duyệt: ' + ($json.actionType || 'AUTO')
    }
  ]
}) }}`,
        options: { timeout: 25000 },
      };
      if (wf.connections[oldName]) {
        wf.connections[n.name] = wf.connections[oldName];
        delete wf.connections[oldName];
      }
      for (const c of Object.values(wf.connections)) {
        for (const branch of c.main || []) {
          for (const edge of branch) {
            if (edge.node === oldName) edge.node = n.name;
          }
        }
      }
    }
    if (n.name === 'Đóng Gói Gói Hỗ Trợ Đời Sống') {
      n.parameters.jsCode = `const inputItem = $input.first().json;
let rawText = String(inputItem?.message?.content || '');
let parsed = null;
try {
  const m = rawText.match(/\\{[\\s\\S]*\\}/);
  if (m) parsed = JSON.parse(m[0]);
} catch {}

const original = $('Tra Cứu & Chuẩn Hóa Lịch Sử Sức Khỏe').first().json;
let actionType = original.actionType && ['COFFEE_VOUCHER', 'COUNSELING_CHAT', 'WORKLOAD_RELIEF'].includes(original.actionType)
  ? original.actionType
  : (parsed?.actionType || 'COFFEE_VOUCHER');

let packageTitle = parsed?.packageTitle || 'Gói Phục Hồi Năng Lượng: E-Voucher Cafe & Half-day Rest';
if (actionType === 'COUNSELING_CHAT') packageTitle = 'Buổi Trò Chuyện Tâm Lý 1-on-1 Bảo Mật với HR Lead';
if (actionType === 'WORKLOAD_RELIEF') packageTitle = 'Điều Phối Giảm Tải Sprint & Cẩm Nang Mindfulness Chống Burnout';

return [{
  json: {
    ...original,
    actionCode: 'ACT_LLM_' + Date.now(),
    actionType,
    packageTitle,
    executedAt: new Date().toISOString()
  }
}];`;
    }
    if (n.name === 'Gmail: Gửi E-Voucher Nghỉ Dưỡng / Cafe') {
      n.parameters.toEmail = "={{ $('Tra Cứu & Chuẩn Hóa Lịch Sử Sức Khỏe').first().json.employeeEmail }}";
      n.parameters.subject = "={{ $('Tra Cứu & Chuẩn Hóa Lịch Sử Sức Khỏe').first().json.emailSubject || '☕ [UpCareer Care] Tặng bạn E-Voucher Cafe & Nghỉ ngơi nạp năng lượng!' }}";
      n.parameters.html = "={{ ($('Tra Cứu & Chuẩn Hóa Lịch Sử Sức Khỏe').first().json.customMessage || ('Thân gửi <b>' + $json.employeeName + '</b>, Công ty gửi tặng bạn <b>Mã Voucher: UPCAREER-CARE-2026</b> theo chính sách KB-BENEFITS-01.')).replace(/\\n/g, '<br/>') }}";
    }
    if (n.name === 'Gmail: Gửi Cẩm Nang Mindfulness & Đề Xuất Giảm Tải') {
      n.parameters.toEmail = "={{ $('Tra Cứu & Chuẩn Hóa Lịch Sử Sức Khỏe').first().json.employeeEmail }}";
      n.parameters.subject = "={{ $('Tra Cứu & Chuẩn Hóa Lịch Sử Sức Khỏe').first().json.emailSubject || '🧘 [UpCareer Wellness] Cẩm nang Mindfulness & Kế hoạch cân bằng Sprint' }}";
      n.parameters.html = "={{ ($('Tra Cứu & Chuẩn Hóa Lịch Sử Sức Khỏe').first().json.customMessage || ('Chào <b>' + $json.employeeName + '</b>, HR đã phối hợp cùng Tech Lead điều chỉnh khối lượng Sprint cho bạn theo gói: ' + $json.packageTitle)).replace(/\\n/g, '<br/>') }}";
    }
    if (n.name === 'Slack: Điều Phối Buổi 1-on-1 Lắng Nghe') {
      n.parameters.jsonBody = n.parameters.jsonBody.replace('Gemini Agent', 'Hệ thống Local LLM (Đã được HR phê duyệt)');
    }
  }
  fs.writeFileSync(p, JSON.stringify(wf, null, 2) + '\n');
}

// 3. Upgrade WF_03: Weekly Pulse Survey Dispatcher & Local LLM eNPS Digest
{
  const p = path.join(wfDir, '03_weekly_survey_dispatcher.json');
  const wf = JSON.parse(fs.readFileSync(p, 'utf8'));
  wf.id = wf.id || 'S8TqTTzc3mmcFRbm';
  wf.name = '[HR] 03 - Weekly Pulse Survey Dispatcher & Local LLM eNPS Digest';
  wf.active = true;

  for (const n of wf.nodes) {
    if (n.name === 'Webhook: Kích Hoạt Khảo Sát Tuần') {
      n.parameters.responseMode = 'onReceived';
      n.webhookId = n.webhookId || 'weekly-survey-dispatcher-wh';
    }
    if (n.name === 'Tạo Magic Link & Token Khảo Sát Tuần') {
      n.parameters.jsCode = n.parameters.jsCode.replace('http://192.168.2.123:3000', 'http://localhost:3000');
    }
    if (n.name === 'Gmail: Gửi Thư Mời Khảo Sát Tuần') {
      n.parameters.html = n.parameters.html.replace('Gemini AI', 'Hệ thống Local LLM nội bộ UpCareer');
      n.parameters.toEmail = '={{ $json.email }}';
    }
    if (n.id === 'wf3-gemini-executive') {
      const oldName = n.name;
      n.id = 'wf3-ollama-executive';
      n.name = 'Local LLM Ollama: Phân Tích Xu Hướng & Báo Cáo Lãnh Đạo';
      n.type = 'n8n-nodes-base.httpRequest';
      n.typeVersion = 4.2;
      delete n.credentials;
      n.continueOnFail = true;
      n.parameters = {
        method: 'POST',
        url: OLLAMA_CHAT_URL,
        sendBody: true,
        specifyBody: 'json',
        jsonBody: `={{ JSON.stringify({
  model: 'qwen2.5:3b',
  stream: false,
  options: { temperature: 0.2 },
  messages: [
    { role: 'system', content: 'Bạn là Cố vấn Phân tích Nhân sự nội bộ UpCareer. Tóm tắt ngắn gọn 3 ý tiếng Việt cho Ban điều hành về chỉ số eNPS tuần.' },
    { role: 'user', content: 'eNPS: +' + $json.enpsScore + ', Tỷ lệ phản hồi: ' + $json.responseRate + ', Trạng thái: ' + $json.healthStatus }
  ]
}) }}`,
        options: { timeout: 30000 },
      };
      if (wf.connections[oldName]) {
        wf.connections[n.name] = wf.connections[oldName];
        delete wf.connections[oldName];
      }
      for (const c of Object.values(wf.connections)) {
        for (const branch of c.main || []) {
          for (const edge of branch) {
            if (edge.node === oldName) edge.node = n.name;
          }
        }
      }
    }
    if (n.name === 'Sheets: Lưu Báo Cáo eNPS Executive') {
      n.parameters.jsonBody = n.parameters.jsonBody.replace(
        '$json.content?.parts?.[0]?.text || $json.content',
        '$json.message?.content',
      );
      n.continueOnFail = true;
    }
    if (n.name === 'Slack: Báo Cáo Tổng Kết Tuần Tới Leadership') {
      n.parameters.jsonBody = n.parameters.jsonBody
        .replace('GEMINI eNPS DIGEST', 'LOCAL LLM eNPS DIGEST')
        .replace('$json.content?.parts?.[0]?.text || $json.content', '$json.message?.content');
    }
  }
  fs.writeFileSync(p, JSON.stringify(wf, null, 2) + '\n');
}

// 4. Upgrade WF_10: Honor HR's Approved Subject & Custom Message in Semi-Automatic Mode
{
  const p = path.join(wfDir, 'WF_10_cert_expiration_alert.json');
  const wf = JSON.parse(fs.readFileSync(p, 'utf8'));
  for (const n of wf.nodes) {
    if (n.name === 'Parse Reminder Form Payload') {
      n.parameters.jsCode = `const raw = $input.first().json.body || $input.first().json;
const employee_name = raw.employeeName || 'Nhân sự';
const email = raw.employeeEmail || '';
const name = raw.courseName || 'Khóa đào tạo chuyên môn';
const dueDateStr = raw.dueDate || '30/12/2026';

let expiry = new Date();
if (dueDateStr.includes('/')) {
  const parts = dueDateStr.split('/');
  if (parts.length === 3) {
    expiry = new Date(\`\${parts[2]}-\${parts[1]}-\${parts[0]}\`);
  }
} else {
  expiry = new Date(dueDateStr);
}
if (isNaN(expiry.getTime())) {
  expiry = new Date(Date.now() + 7 * 86400000);
}

const now = new Date();
const daysLeft = Math.ceil((expiry - now) / 86400000);

return [{
  json: {
    id: 'reminder-' + Date.now(),
    name,
    issuer: 'Hệ Thống Đào Tạo Doanh Nghiệp (L&D UpCareer)',
    employee_name,
    email,
    days_left: daysLeft,
    expiry_formatted: expiry.toISOString().split('T')[0],
    is_expired: daysLeft < 0,
    approved_subject: raw.emailSubject || '',
    approved_body: raw.customMessage || '',
    approved_by: raw.approvedBy || 'HR L&D'
  }
}];`;
    }
    if (n.name === '9. Consolidate Alert Stream') {
      n.parameters.jsCode = n.parameters.jsCode.replace(
        'const emailSubject =',
        'const customSubj = data.approved_subject;\nconst customMsg = data.approved_body;\nconst defaultSubject =',
      ).replace(
        'email_subject: emailSubject,',
        'email_subject: customSubj || defaultSubject,',
      ).replace(
        'email_html: emailHtml,',
        'email_html: customMsg ? `<div style="font-family:Arial,sans-serif;padding:24px;max-width:600px;margin:0 auto;border:1px solid #e2e8f0;border-radius:12px;">${customMsg.replace(/\\n/g, "<br/>")}<hr style="margin:20px 0;border:0;border-top:1px solid #e2e8f0;"/><small style="color:#64748b;">Đã kiểm duyệt bán tự động bởi: ${data.approved_by || "Phòng Nhân sự UpCareer"}</small></div>` : emailHtml,',
      );
    }
    if (n.name === '10. Send Expiration Warning Email') {
      n.parameters.toEmail = '={{ $json.email }}';
    }
  }
  fs.writeFileSync(p, JSON.stringify(wf, null, 2) + '\n');
}

// Verify ZERO Gemini / external AI references across ALL 12 workflow JSON files
const files = fs.readdirSync(wfDir).filter((f) => f.endsWith('.json'));
for (const file of files) {
  const raw = fs.readFileSync(path.join(wfDir, file), 'utf8').toLowerCase();
  for (const banned of ['gemini', 'googlepalmapi', 'generativelanguage.googleapis']) {
    if (raw.includes(banned)) {
      throw new Error(`Found banned AI reference "${banned}" in ${file}`);
    }
  }
}
console.log(`Successfully upgraded & verified ${files.length} workflow JSON files with ZERO Gemini/AI keys!`);
