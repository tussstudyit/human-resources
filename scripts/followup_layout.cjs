const labels = {
  'Receive Approved Action': 'Nhận yêu cầu đã duyệt',
  'Validate Request': 'Kiểm tra mã và khóa API',
  'Request Valid?': 'Yêu cầu hợp lệ?',
  'Reject Request': 'Từ chối yêu cầu sai',
  'Claim Approved Delivery': 'Đăng ký lượt gửi',
  'Delivery Claimed?': 'Được phép gửi?',
  'Already Handled': 'Trả trạng thái đã xử lý',
  'Accept Delivery': 'Xác nhận tiếp nhận',
  'Reject Unauthorized or Unavailable': 'Báo lỗi đăng ký lượt gửi',
  'Plan Interview': 'Kiểm tra giờ và người phỏng vấn',
  'Online Interview?': 'Phỏng vấn trực tuyến?',
  'Check Calendar Availability': 'Tra lịch Google',
  'Check Busy Intervals': 'Đối chiếu giờ bận',
  'Slot Available?': 'Khung giờ còn trống?',
  'Create Google Calendar and Meet': 'Tạo lịch và phòng Meet',
  'Validate Calendar Result': 'Kiểm tra lịch và liên kết',
  'Calendar Confirmed?': 'Lịch và Meet hợp lệ?',
  'Build Invitation and ICS': 'Soạn thư mời và tệp lịch',
  'Build Talent Pool Feedback': 'Soạn phản hồi theo vòng tuyển',
  'Send Candidate Email': 'Gửi thư cho ứng viên',
  'Inspect SMTP Outcome': 'Kiểm tra phản hồi SMTP',
  'Prepare Delivery Failure': 'Tổng hợp lỗi xử lý',
  'Record Preparation Failure': 'Lưu lỗi trước khi gửi',
  'Record Actual Delivery': 'Lưu kết quả gửi thư',
};

function layout(wf, number) {
  const interview = number === 5;
  wf.name = interview ? '[HR] WF_05 · Xếp lịch và gửi thư mời phỏng vấn'
    : '[HR] WF_06 · Thông báo kết quả ứng tuyển';
  const byKey = new Map(wf.nodes.map(n => [n.name, n]));
  const placed = new Set();
  function place(key, x, y) {
    if (!byKey.has(key) || placed.has(key)) throw Error('Invalid layout: ' + key);
    placed.add(key);
    const node = byKey.get(key);
    node.position = [x, y];
    return node.id;
  }
  place('Receive Approved Action', 0, 160);
  wf.nodeGroups = [];
  const COL_STEP = 260;
  const ROW_STEP = 220;
  let stageX = 320;
  function stage(key, title, question, description, rows) {
    const index = wf.nodeGroups.length;
    const id = 'wf0' + number + '-' + key;
    const startX = stageX;
    let maxCol = 0;
    let maxRow = 0;
    const nodeIds = rows.flatMap(([row, offset, ...keys]) => {
      if (row > maxRow) maxRow = row;
      return keys.map((k, i) => {
        if (offset + i > maxCol) maxCol = offset + i;
        return place(k, startX + (offset + i) * COL_STEP, 160 + row * ROW_STEP);
      });
    });
    const stageWidth = (maxCol + 1) * COL_STEP;
    wf.nodeGroups.push({ id, name: (index + 1) + ' · ' + title, description, nodeIds });
    wf.nodes.push({
      id: id + '-guide',
      name: question,
      type: 'n8n-nodes-base.stickyNote',
      typeVersion: 1,
      position: [startX - 50, 35],
      parameters: {
        color: key === 'result' ? 3 : [4, 5, 6][index],
        width: Math.max(460, stageWidth + 60),
        height: Math.max(280, (maxRow + 1) * ROW_STEP + 185),
        content: '## ' + (index + 1) + ' · ' + title + ' — ' + question + '\n' + description,
      },
    });
    stageX = startX + stageWidth + 180;
  }
  const validation = [
    [0, 0, 'Validate Request', 'Request Valid?'],
    [1, 2, 'Reject Request'],
  ];
  const claim = [
    [0, 0, 'Claim Approved Delivery', 'Delivery Claimed?', 'Accept Delivery'],
    [1, 1, 'Reject Unauthorized or Unavailable', 'Already Handled'],
  ];
    stage('intake', 'Xác nhận lượt gửi', 'Khi nào gửi thư?',
      'HR đã duyệt yêu cầu. Hệ thống kiểm tra mã và chỉ xử lý khi đăng ký được lượt gửi để tránh gửi trùng.', [
        ...validation, ...claim.map(([row, offset, ...keys]) => [row, offset + 2, ...keys]),
      ]);
  if (interview) {
    stage('calendar', 'Xếp lịch và gửi thư mời', 'Có cần tạo Google Meet?',
      'Trực tuyến cần kiểm tra lịch và tạo Meet. Phỏng vấn tại văn phòng đi thẳng đến bước soạn thư mời kèm tệp lịch.', [
        [0, 0, 'Plan Interview', 'Online Interview?'],
        [1, 2, 'Check Calendar Availability', 'Check Busy Intervals', 'Slot Available?',
          'Create Google Calendar and Meet', 'Validate Calendar Result', 'Calendar Confirmed?'],
        [0, 8, 'Build Invitation and ICS', 'Send Candidate Email'],
        [2, 9, 'Prepare Delivery Failure', 'Record Preparation Failure'],
      ]);
  } else {
    stage('mail', 'Soạn và gửi phản hồi', 'Ứng viên nhận thư gì?',
      'Thư phản hồi theo vòng tuyển dụng và quyết định của HR về việc từ chối hay lưu hồ sơ cho cơ hội sau.', [
        [0, 0, 'Build Talent Pool Feedback', 'Send Candidate Email'],
        [1, 1, 'Prepare Delivery Failure', 'Record Preparation Failure'],
      ]);
  }
  stage('result', 'Ghi nhận kết quả', 'Thư đã gửi được chưa?',
    'Chỉ ghi đã gửi khi máy chủ nhận thư cho đúng địa chỉ. Nếu có lỗi, hệ thống lưu thất bại hoặc chưa xác định.', [
      [0, 0, 'Inspect SMTP Outcome', 'Record Actual Delivery'],
    ]);
  if (placed.size !== byKey.size) throw Error('Unplaced workflow nodes');
  for (const [key, node] of byKey) {
    node.name = labels[key];
    node.parameters = JSON.parse(JSON.stringify(node.parameters).replace(/\$\('([^']+)'\)/g, (_, ref) => {
      if (!byKey.has(ref)) throw Error('Unknown reference: ' + ref);
      return "$('" + labels[ref] + "')";
    }));
  }
  wf.connections = Object.fromEntries(Object.entries(wf.connections).map(([key, outputs]) => {
    for (const edge of outputs.main.flat()) edge.node = labels[edge.node];
    return [labels[key], outputs];
  }));
  return wf;
}
module.exports = { layout, labels };
