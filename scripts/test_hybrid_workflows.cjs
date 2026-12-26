const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=f=>JSON.parse(fs.readFileSync(`n8n/workflows/${f}`,'utf8'));
const wf=read('WF_04_cv_parser_ai_scoring.json'),interview=read('WF_05_interview_scheduler.json'),reject=read('WF_06_rejection_notification.json');
async function run(w,name,input,previous={},helpers={}){
 const source=w.nodes.find(n=>n.name===name).parameters.jsCode;
 const context={$json:input,$input:{first:()=>input.json?input:{json:input},all:()=>[{json:input}]},
  $:name=>({first:()=>({json:previous[name]})}),Buffer,URL};
 return (await vm.runInNewContext('(async function(){'+source+'}).call(thisArg)',{...context,thisArg:{helpers}},{timeout:1000}))[0];
}
test('exports contain executable, connected nodes and zero external AI API keys or Gemini URLs',()=>{
 for(const w of [wf,interview,reject]){
  const names=new Set(w.nodes.map(n=>n.name));assert.equal(names.size,w.nodes.length);
  for(const n of w.nodes){
   if(n.type.endsWith('.code'))new (Object.getPrototypeOf(async function(){}).constructor)(n.parameters.jsCode);
   if(n.type.endsWith('.webhook'))assert.ok(n.webhookId,'Stable production webhook path requires webhookId');
   for(const p of n.parameters.headerParameters?.parameters||[])if(p.name==='x-api-key')assert.ok(p.value.startsWith('='));
   if(n.parameters.url?.includes('{{'))assert.ok(n.parameters.url.startsWith('='));
  }
  for(const [source,outs] of Object.entries(w.connections)){assert.ok(names.has(source));for(const edges of Object.values(outs).flat())for(const e of edges)assert.ok(names.has(e.node));}
 }
 const executable = wf.nodes.filter(n => !n.type.endsWith('.stickyNote'));
 assert.ok(executable.length >= 45 && executable.length <= 55);
 const grouped = wf.nodeGroups.flatMap(group => group.nodeIds);
 assert.deepEqual(grouped.sort(), executable.filter(n => !n.type.endsWith('.webhook')).map(n => n.id).sort());
 for (const node of wf.nodes) {
  for (const [,ref] of JSON.stringify(node.parameters).matchAll(/\$\('([^']+)'\)/g)) {
   assert.ok(executable.some(n => n.name === ref), node.name + ' references missing node ' + ref);
  }
 }
 const serialized=JSON.stringify(wf).toLowerCase();
 assert.ok(!serialized.includes('gemini'));
 assert.ok(!serialized.includes('generativelanguage'));
 assert.ok(!serialized.includes('googlepalmapi'));
});
test('WF04 accepts any valid versioned rubric, without requiring HR approval',()=>{
 const gate=wf.nodes.find(n=>n.name==='Có tiêu chí chấm?');
 assert.ok(gate);const condition=gate.parameters.conditions.conditions[0].leftValue;
 assert.ok(condition.includes('requiredSkills'));assert.ok(!condition.includes('approvedAt'));
 assert.ok(!JSON.stringify(wf).includes('RUBRIC_APPROVAL_REQUIRED'));
 assert.ok(wf.nodes.find(n=>n.name==='Báo thiếu tiêu chí').parameters.jsCode.includes('JD_REQUIREMENTS_REQUIRED'));
});
test('upstream error and truncated Local LLM output never become valid scored extractions',async()=>{
 const previous={'Chuẩn bị dữ liệu lượt chấm':{ctx:{evaluationId:'synthetic'}}};
 for(const response of [{error:'rate limited'},{done:true,done_reason:'length',message:{content:'{}'}},
  {done:true,done_reason:'stop',message:{content:'{"matchScore":95}'}}]){
  const output=await run(wf,'Kiểm tra dữ liệu AI',response,previous);assert.equal(output.json.valid,false);assert.equal(output.json.matchScore,undefined);
 }
});
test('document evidence drives score; repair and initial validation use the same schema',async()=>{
 const ctx={evaluationId:'synthetic',rubric:{requiredSkills:['Node.js'],weights:{skills:40,projects:30,production:20,discipline:10}},referenceDate:'2026-10-30'};
 const extraction={claims:[{criterion:'skills',skill:'NodeJS',quote:'Developed a NodeJS application.',segmentId:'s1'}],employmentIntervals:[],missingInformation:[]};
 const response={done:true,done_reason:'stop',message:{role:'assistant',content:JSON.stringify(extraction)}};
 for(const name of ['Kiểm tra dữ liệu AI','Kiểm tra dữ liệu đã sửa'])assert.equal((await run(wf,name,response,{'Chuẩn bị dữ liệu lượt chấm':{ctx}})).json.valid,true);
 const scored=await run(wf,'Tính điểm theo trọng số',{ctx,extraction,segments:[{id:'s1',text:'Developed a NodeJS application.'}]});
 assert.equal(scored.json.report.matchScore,40);
});
test('JD enrichment failure uses only the approved rubric, without inventing skills',async()=>{
 const ctx={rubric:{id:'approved',requiredSkills:['Flutter','Dart']}};
 const out=await run(wf,'Kiểm tra kết quả phân tích',{error:{status:503}},{'Chuẩn bị dữ liệu lượt chấm':{ctx}});
 assert.equal(out.json.valid,true);assert.deepEqual(Array.from(out.json.jdAnalysis.requiredSkills),ctx.rubric.requiredSkills);
 assert.equal(out.json.jdAnalysisWarning,'JD_ENRICHMENT_UNAVAILABLE');
 const missing=await run(wf,'Kiểm tra kết quả phân tích',{error:{status:429}},{'Chuẩn bị dữ liệu lượt chấm':{ctx:{}}});
 assert.equal(missing.json.valid,false);
 const fenced=await run(wf,'Kiểm tra kết quả phân tích',{done:true,done_reason:'stop',message:{content:'```json\n{"requiredSkills":["NodeJS"]}\n```'}},{'Chuẩn bị dữ liệu lượt chấm':{ctx}});
 assert.equal(fenced.json.jdAnalysis.requiredSkills[0],'NodeJS');assert.equal(fenced.json.jdAnalysisWarning,null);
});
test('provider failures are classified and never sent to schema repair or scoring',async()=>{
 for(const [status,code] of [[429,'AI_RATE_LIMITED'],[503,'AI_PROVIDER_UNAVAILABLE'],[403,'AI_AUTH_FAILED']]){
  const out=await run(wf,'Kiểm tra dữ liệu AI',{error:{status}},{'Chuẩn bị dữ liệu lượt chấm':{ctx:{}}});
  assert.equal(out.json.valid,false);assert.equal(out.json.errorCode,code);
 }
 const check=wf.nodes.find(n=>n.name==='Có thể thử sửa?');
 assert.ok(check.parameters.conditions.conditions[0].leftValue.includes('AI_RATE_LIMITED'));
 assert.equal(wf.connections['Có thể thử sửa?'].main[1][0].node,'Chuyển HR xem xét');
});
test('PDF NUL bytes never reach the evidence segments sent to the provider or callback',async()=>{
 const out=await run(wf,'Chia CV thành đoạn',{ctx:{},text:'Developed Node\u0000JS applications. Ứng dụng 😀.'});
 assert.equal(out.json.segments[0].text,'Developed NodeJS applications. Ứng dụng 😀.');
});
test('invitation contains real calendar link and actual CRLF ICS attachment',async()=>{
 const ctx={candidateName:'<script>',candidateEmail:'synthetic@example.invalid',jobTitle:'Node.js',evaluationId:'synthetic',rsvpUrl:'https://example.invalid/rsvp?token=x'};
 const plan={ctx,online:true,type:'ONLINE',start:'2026-11-04T02:30:00.000Z',end:'2026-11-04T03:30:00.000Z'};
 let content;
 const out=await run(interview,'Soạn thư mời và tệp lịch',{meetUrl:'https://meet.google.com/abc-defg-hij',eventId:'real-event'},
  {'Kiểm tra giờ và người phỏng vấn':plan},{prepareBinaryData:async buffer=>{content=buffer.toString();return {data:'test'};}});
 assert.ok(content.includes('\r\n'));assert.ok(!content.includes('\\r\\n'));assert.ok(out.binary.calendar);
 assert.ok(out.json.html.includes('&lt;script&gt;'));assert.equal(out.json.metadata.isRealGoogleMeet,true);
});
test('SMTP failure is persisted instead of reported as sent',async()=>{
 const ctx={candidateEmail:'synthetic@example.invalid'};
 for(const w of [interview,reject]){
  const name=w===interview?'Soạn thư mời và tệp lịch':'Soạn phản hồi theo vòng tuyển';
  const previous={[name]:{ctx,metadata:{}}};
  assert.equal((await run(w,'Kiểm tra phản hồi SMTP',{error:'SMTP refused'},previous)).json.status,'FAILED');
  assert.equal((await run(w,'Kiểm tra phản hồi SMTP',{accepted:['synthetic@example.invalid']},previous)).json.status,'SENT');
 }
});
test('interview wording is factual and uses the actual schedule for online and office interviews',async()=>{
 const ctx={candidateName:'Anh <Huy>',candidateEmail:'test@example.invalid',jobTitle:'Backend & API',evaluationId:'test',rsvpUrl:'https://example.invalid/rsvp?token=x'};
 for(const online of [true,false]){
  const plan={ctx,online,type:online?'ONLINE':'OFFLINE',start:'2026-11-04T07:00:00.000Z',end:'2026-11-04T08:00:00.000Z'};
  const out=await run(interview,'Soạn thư mời và tệp lịch',online?{meetUrl:'https://meet.google.com/abc-defg-hij',eventId:'test'}:{},{'Kiểm tra giờ và người phỏng vấn':plan},{prepareBinaryData:async()=>({data:'test'})});
  assert.ok(out.json.subject.startsWith('[UpCareer] Thư mời phỏng vấn | '));
  for(const text of ['Kính gửi Anh/Chị','Bộ phận Tuyển dụng UpCareer','14:00 – 15:00','UTC+7','Anh &lt;Huy&gt;','Backend &amp; API','upcareercvresources@gmail.com'])assert.ok(out.json.html.includes(text),text);
  assert.ok(!out.json.html.includes('rất ấn tượng'));assert.ok(!out.json.html.includes('Hệ thống Quản lý Tuyển dụng AI'));
  assert.equal(out.json.html.includes('kiểm tra camera'),online);
  assert.ok(out.binary.calendar);assert.equal(out.json.metadata.isRealGoogleMeet,online);
 }
});
test('feedback addresses the actual recruitment stage without unsupported praise or retention promises',async()=>{
 const stages={CV_SCREENING:'đã gửi hồ sơ',POST_INTERVIEW:'tham gia buổi phỏng vấn',TECHNICAL_TEST:'bài đánh giá chuyên môn',CULTURE_FIT:'cách thức làm việc',TOP_TALENT:'tham gia quy trình tuyển dụng'};
 for(const [stage,thanks] of Object.entries(stages)){
  const ctx={candidateName:'<Huy>',jobTitle:'Backend & API',options:{stage},cxUrl:'https://example.invalid/cx?token=x'};
  const out=await run(reject,'Soạn phản hồi theo vòng tuyển',{}, {'Đăng ký lượt gửi':ctx});
  assert.equal(out.json.metadata.scenario,stage);assert.ok(out.json.metadata.reEngagementDate);
  for(const text of [thanks,'Kính gửi Anh/Chị','&lt;Huy&gt;','Bộ phận Tuyển dụng UpCareer','hoàn toàn tự nguyện','upcareercvresources@gmail.com'])assert.ok(out.json.html.includes(text),text);
  for(const text of ['180 ngày','đầu tiên','đánh giá rất cao','30 giây'])assert.ok(!out.json.html.includes(text),text);
  assert.ok(out.json.subject.startsWith('[UpCareer] Thông báo kết quả ứng tuyển | '));
 }
});
test('explicit rejection uses WF06 without talent-pool metadata or a future-contact promise',async()=>{
 const ctx={candidateName:'TEST',jobTitle:'TEST Role',options:{stage:'CV_SCREENING',decision:'REJECT'},cxUrl:'https://example.invalid/cx'};
 const out=await run(reject,'Soạn phản hồi theo vòng tuyển',{}, {'Đăng ký lượt gửi':ctx});
 assert.equal(out.json.metadata.status,'REJECTED');assert.equal(out.json.metadata.tier,undefined);assert.equal(out.json.metadata.reEngagementDate,undefined);
 assert.ok(out.json.html.includes('Thông tin hỗ trợ'));assert.ok(!out.json.html.includes('mong có cơ hội kết nối'));
});
test('WF05 uses HR slot and stops before Meet if either calendar is busy or unavailable',async()=>{
 const start='2099-01-01T02:00:00.000Z',end='2099-01-01T03:00:00.000Z',interviewer='test@example.invalid';
 const ctx={options:{start,end,interviewer,interviewType:'ONLINE'}};
 const plan=(await run(interview,'Kiểm tra giờ và người phỏng vấn',{}, {'Đăng ký lượt gửi':ctx})).json;
 assert.equal(plan.start,start);
 for(const [calendar,expected] of [[{busy:[]},null],[{busy:[{start,end}]},'SLOT_BUSY'],[{errors:[{}]},'CALENDAR_UNAVAILABLE'],[null,'CALENDAR_UNAVAILABLE']]){
  const r=await run(interview,'Đối chiếu giờ bận',{calendars:{primary:{busy:[]},[interviewer]:calendar}},{'Kiểm tra giờ và người phỏng vấn':plan});
  assert.equal(r.json.errorCode,expected);assert.equal(r.json.available,!expected);
 }
 assert.equal(interview.connections['Khung giờ còn trống?'].main[1][0].node,'Tổng hợp lỗi xử lý');
});
test('WF05 cannot repeat Calendar creation when email failed after event creation',async()=>{
 const r=await run(interview,'Kiểm tra phản hồi SMTP',{error:'SMTP refused'},{'Soạn thư mời và tệp lịch':{ctx:{},metadata:{googleCalendarEventId:'created'}}});
 assert.equal(r.json.status,'UNKNOWN');
});
test('WF05 and WF06 correlate claims and results with their original attempt',()=>{
 for(const w of [interview,reject])for(const name of ['Đăng ký lượt gửi','Lưu kết quả gửi thư'])
  assert.match(w.nodes.find(n=>n.name===name).parameters.jsonBody,/attemptId/);
});
test('missing SMTP result is inconclusive and Calendar id survives a missing Meet URL',async()=>{
 const ctx={candidateEmail:'synthetic@example.invalid',options:{interviewType:'ONLINE',start:'2099-01-01T00:00:00Z'}};
 for(const w of [interview,reject]){
  const node=w===interview?'Soạn thư mời và tệp lịch':'Soạn phản hồi theo vòng tuyển';
  assert.equal(w.connections[node].main[1][0].node,'Tổng hợp lỗi xử lý');
  const previous={[node]:{ctx,metadata:{}}};
  assert.equal((await run(w,'Kiểm tra phản hồi SMTP',{},previous)).json.status,'UNKNOWN');
  assert.equal((await run(w,'Kiểm tra phản hồi SMTP',{rejected:[ctx.candidateEmail]},previous)).json.status,'FAILED');
 }
 const r=await run(interview,'Tổng hợp lỗi xử lý',{eventId:'existing-event'},{'Đăng ký lượt gửi':ctx});
 assert.equal(r.json.status,'UNKNOWN');
 assert.equal(r.json.metadata.googleCalendarEventId,'existing-event');
});

test('WF04 progress is authenticated, bounded and non-blocking on failure',()=>{
 const updates=wf.nodes.filter(n=>n.parameters.url?.endsWith('/progress'));
 const steps = updates.map(n => n.parameters.jsonBody.match(/step:'([A-Z]+)'/)[1]);
 assert.deepEqual(steps.sort(), ['EXTRACT','FEEDBACK','JD','PDF','REPAIR','VERIFY']);
 for (const n of updates) {
  assert.equal(n.onError,'continueRegularOutput');
  assert.ok(n.parameters.options.timeout<=2500);
  assert.ok(n.parameters.jsonBody.includes('claimToken'));
  assert.ok(n.name.startsWith('Tiến độ · '));
  assert.ok(n.credentials?.httpHeaderAuth || n.parameters.headerParameters?.parameters.some(p=>p.name==='x-api-key'));
  assert.equal(wf.connections[n.name].main[0].length,1);
 }
});

test('WF05 and WF06 group each step once and resolve all localized expressions', () => {
  for (const w of [interview, reject]) {
    const steps = w.nodes.filter(n => !n.type.endsWith('.stickyNote'));
    const ids = steps.filter(n => !n.type.endsWith('.webhook')).map(n => n.id);
    assert.deepEqual(w.nodeGroups.flatMap(g => g.nodeIds).sort(), ids.sort());
    assert.equal(w.nodes.length - steps.length, w.nodeGroups.length);
    for (const n of steps) {
      for (const [, name] of JSON.stringify(n.parameters).matchAll(/\$\('([^']+)'\)/g)) {
        assert.ok(steps.some(step => step.name === name), name);
      }
    }
  }
});

test('WF06 records template errors before SMTP without accessing Calendar', async () => {
  const ctx = { attemptId: 'test', options: {} };
  const result = await run(reject, 'Tổng hợp lỗi xử lý', {}, {'Đăng ký lượt gửi': ctx});
  assert.equal(result.json.status, 'FAILED');
  assert.equal(result.json.ctx.attemptId, 'test');
  assert.equal(result.json.metadata.errorCode, 'PROVIDER_OR_PROCESSING_FAILED');
});
