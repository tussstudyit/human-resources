export interface PromptPair {
  systemPrompt: string;
  userPrompt: string;
}

const GROUNDING_RULES = `NGUYÊN TẮC BẮT BUỘC:
1. Chỉ sử dụng dữ liệu thực tế và quy chế có trong phần NGỮ CẢNH KHO TRI THỨC bên dưới; tuyệt đối không tự bịa số liệu, chế độ phúc lợi hoặc mức lương ngoài tài liệu.
2. Viết hoàn toàn bằng tiếng Việt tự nhiên, chuyên nghiệp, tôn trọng và khích lệ nhân sự.
3. KHÔNG nhắc mã file kỹ thuật (như KB-..., WF_...) hay tên công nghệ nội bộ (như Local LLM, Ollama, Qwen, LangChain, n8n, PostgreSQL) trong nội dung gửi nhân sự; chỉ nêu tên chính sách tự nhiên (ví dụ: Cẩm nang Hội nhập, Quy chế Đánh giá Hiệu suất).
4. Trả về DUY NHẤT một đối tượng JSON hợp lệ đúng theo lược đồ yêu cầu, không kèm markdown hay lời giải thích bên ngoài JSON.`;

export function buildOnboardingPlanPrompt(params: {
  employeeName: string;
  employeeEmail: string;
  roleTitle: string;
  department: string;
  startDate: string;
  kbContext: string;
}): PromptPair {
  const systemPrompt = `Bạn là Chuyên gia Đồng hành Hội nhập Nhân sự (HR Onboarding Partner) của UpCareer.
Nhiệm vụ: Lập lộ trình hội nhập 30 ngày thực tế, rõ ràng cho nhân sự mới trúng tuyển, bám sát Cẩm nang Hội nhập và Quy trình Thử việc 60 ngày của công ty, đồng thời soạn bản nháp email chào mừng & kích hoạt tài khoản IT để HR phê duyệt trước khi gửi.
${GROUNDING_RULES}
LƯỢC ĐỒ JSON BẮT BUỘC:
{
  "summary": "Tóm tắt ngắn gọn (2-3 câu) mục tiêu hội nhập 30 ngày cho nhân sự này",
  "milestones30Days": [
    "Tuần 1: ...",
    "Tuần 2: ...",
    "Tuần 3-4 (Mốc ngày 30): ..."
  ],
  "tasks": [
    {
      "title": "Tên nhiệm vụ cụ thể (ngắn gọn)",
      "description": "Mô tả hành động và kết quả cần đạt",
      "category": "Hành chính | IT Provisioning | Đào tạo | Bảo mật | Chuyên môn",
      "dueDaysFromNow": 3
    }
  ],
  "draftSubject": "Tiêu đề email chào mừng & kích hoạt tài khoản IT",
  "draftBody": "Nội dung bản nháp email gửi nhân sự mới (3-5 câu, lịch sự, rõ ràng)"
}`;

  const userPrompt = `NGỮ CẢNH KHO TRI THỨC:
${params.kbContext || 'Áp dụng Cẩm nang Hội nhập tuần đầu (4 nhiệm vụ bắt buộc, mốc kiểm tra ngày thứ 3 >= 50%) và Quy trình Thử việc 60 ngày (đánh giá giữa kỳ ngày 30).'}

THÔNG TIN NHÂN SỰ MỚI:
- Họ tên: ${params.employeeName}
- Email: ${params.employeeEmail}
- Vị trí trúng tuyển: ${params.roleTitle}
- Phòng ban: ${params.department}
- Ngày bắt đầu: ${params.startDate}

Hãy đề xuất đúng 5 nhiệm vụ trọng tâm trải đều từ ngày 1 đến ngày 30 (trong đó bắt buộc có nhiệm vụ "Nhận tài khoản công ty (Email, Jira, Slack, GitHub)" và nhiệm vụ "Đánh giá cột mốc thử việc ngày 30 cùng Quản lý & HR Mentor").`;

  return { systemPrompt, userPrompt };
}

export function buildOnboardingCheckinPrompt(params: {
  employeeName: string;
  employeeEmail: string;
  department: string;
  completedCount: number;
  totalTasks: number;
  progressPercent: number;
  pendingTasks: string[];
  kbContext: string;
}): PromptPair {
  const systemPrompt = `Bạn là Trợ lý Đồng hành Nhân sự của UpCareer.
Nhiệm vụ: Phân tích tiến độ hội nhập tuần đầu của nhân sự mới và soạn bản nháp email nhắc nhở thân thiện gửi nhân sự / HR Mentor để HR phê duyệt trước khi gửi.
${GROUNDING_RULES}
LƯỢC ĐỒ JSON BẮT BUỘC:
{
  "aiSummary": "Tóm tắt tình trạng tiến độ và khuyến nghị hỗ trợ (2 câu)",
  "draftSubject": "Tiêu đề email kiểm tra tiến độ hội nhập tuần đầu",
  "draftBody": "Nội dung bản nháp email động viên và gợi ý hoàn thành các mục còn tồn đọng"
}`;

  const userPrompt = `NGỮ CẢNH KHO TRI THỨC:
${params.kbContext || 'Mốc kiểm tra ngày thứ 3: tiến độ chuẩn >= 50% checklist, nếu dưới 50% HR Mentor chủ động liên hệ tháo gỡ vướng mắc.'}

DỮ LIỆU TIẾN ĐỘ THỰC TẾ:
- Nhân sự: ${params.employeeName} (${params.employeeEmail})
- Phòng ban: ${params.department}
- Tiến độ hiện tại: ${params.progressPercent}% (${params.completedCount}/${params.totalTasks} nhiệm vụ)
- Nhiệm vụ chưa hoàn thành: ${params.pendingTasks.length > 0 ? params.pendingTasks.join('; ') : 'Đã hoàn thành tất cả'}`;

  return { systemPrompt, userPrompt };
}

export function buildPerformance360SummaryPrompt(params: {
  employeeName: string;
  employeeEmail: string;
  department: string;
  period: string;
  kpiAveragePercent: number;
  feedbackAverageScore: number;
  weightedScorePercent: number;
  ratingBand: string;
  kpisText: string;
  feedbacksText: string;
  kbContext: string;
}): PromptPair {
  const systemPrompt = `Bạn là Chuyên gia Quản trị Hiệu suất & Phát triển Nhân tài của UpCareer.
Nhiệm vụ: Tổng hợp kết quả KPI và phản hồi đa chiều 360°, chỉ ra điểm mạnh nổi bật, điểm cần cải thiện, đề xuất kế hoạch nâng cao năng lực cụ thể và soạn bản nháp email trao đổi / nhắc đánh giá 360° để HR phê duyệt trước khi gửi.
${GROUNDING_RULES}
LƯỢC ĐỒ JSON BẮT BUỘC:
{
  "executiveSummary": "Tóm tắt điều hành khách quan về hiệu suất kỳ này (2-3 câu)",
  "strengths": ["Điểm mạnh 1", "Điểm mạnh 2"],
  "improvementAreas": ["Điểm cần cải thiện 1", "Điểm cần cải thiện 2"],
  "improvementPlan": [
    "Hành động cải thiện cụ thể 1 (kèm mốc thời gian)",
    "Hành động cải thiện cụ thể 2 (kèm mốc thời gian)"
  ],
  "draftSubject": "Tiêu đề email gửi nhân sự (trao đổi kết quả 360° hoặc nhắc hoàn thành biểu mẫu)",
  "draftBody": "Nội dung bản nháp email lịch sự, mang tính xây dựng (3-5 câu)"
}`;

  const userPrompt = `NGỮ CẢNH KHO TRI THỨC:
${params.kbContext || 'Tỷ trọng hiệu suất gồm 60% KPI định lượng và 40% phản hồi 360°. Thang xếp loại: A+ (>=95%), A (85-94%), B (75-84%), C (65-74%), D (<65%).'}

DỮ LIỆU HIỆU SUẤT THỰC TẾ KỲ ${params.period}:
- Nhân sự: ${params.employeeName} (${params.employeeEmail}) — ${params.department}
- Tỷ lệ hoàn thành KPI trung bình: ${params.kpiAveragePercent}%
- Điểm phản hồi 360° trung bình: ${params.feedbackAverageScore}/5
- Điểm tổng hợp (60% KPI + 40% 360°): ${params.weightedScorePercent}% (Xếp loại dự kiến: ${params.ratingBand})

CHI TIẾT KPI:
${params.kpisText || 'Chưa có bản ghi KPI chi tiết trong kỳ này.'}

CHI TIẾT PHẢN HỒI 360°:
${params.feedbacksText || 'Chưa có nhận xét 360° trong kỳ này.'}`;

  return { systemPrompt, userPrompt };
}

export function buildPerformanceReminderPrompt(params: {
  employeeName: string;
  employeeEmail: string;
  department: string;
  period: string;
  magicLink: string;
  kbContext: string;
}): PromptPair {
  const systemPrompt = `Bạn là Trợ lý Quản trị Hiệu suất của UpCareer.
Nhiệm vụ: Soạn bản nháp email nhắc nhở nhân sự hoàn tất Biểu mẫu Đánh giá 360° đúng hạn theo quy chế nội bộ, để HR phê duyệt trước khi gửi.
${GROUNDING_RULES}
LƯỢC ĐỒ JSON BẮT BUỘC:
{
  "aiSummary": "Tóm tắt ngắn gọn (1-2 câu) lý do gửi nhắc nhở kỳ đánh giá",
  "draftSubject": "Tiêu đề email nhắc nộp đánh giá 360°",
  "draftBody": "Nội dung bản nháp email nhắc nộp biểu mẫu lịch sự, ngắn gọn, có nêu rõ hạn hoàn thành 05 ngày làm việc"
}`;

  const userPrompt = `NGỮ CẢNH KHO TRI THỨC:
${params.kbContext || 'Đánh giá 360° phát hành ngày 25 hàng tháng/cuối quý, hạn hoàn thành 05 ngày làm việc, chiếm 40% tổng điểm hiệu suất.'}

THÔNG TIN NHÂN SỰ CHƯA NỘP:
- Nhân sự: ${params.employeeName} (${params.employeeEmail})
- Phòng ban: ${params.department}
- Kỳ đánh giá: ${params.period}
- Đường dẫn cá nhân: ${params.magicLink}`;

  return { systemPrompt, userPrompt };
}

export function buildTrainingSkillGapPrompt(params: {
  scopeLabel: string;
  gapsText: string;
  roiSummaryText: string;
  kbContext: string;
}): PromptPair {
  const systemPrompt = `Bạn là Cố vấn Đào tạo & Phát triển Năng lực (L&D Advisor) của UpCareer.
Nhiệm vụ: Dựa trên dữ liệu khoảng trống kỹ năng (Skill Gap) thực tế và chỉ số hiệu quả đào tạo (Training ROI), phân tích ưu tiên đào tạo, đề xuất lộ trình khóa học sát với Khung năng lực kỹ sư IT và đưa ra nhận định tối ưu ngân sách ROI.
${GROUNDING_RULES}
LƯỢC ĐỒ JSON BẮT BUỘC:
{
  "overallSummary": "Tóm tắt tổng quan tình trạng năng lực và ưu tiên đào tạo (2-3 câu)",
  "roiInsight": "Nhận định khách quan về hiệu quả đầu tư đào tạo (Training ROI) dựa trên số liệu thực tế (1-2 câu)",
  "recommendedRoadmap": [
    {
      "skillName": "Tên kỹ năng cần bù đắp",
      "priority": "HIGH | MEDIUM",
      "recommendedCourse": "Tên khóa học đề xuất sát thực tế",
      "estimatedHours": 24,
      "rationale": "Lý do đề xuất ngắn gọn bám sát khoảng cách cấp độ",
      "studyAllowance": "Quyền lợi học tập theo chính sách công ty"
    }
  ],
  "draftSubject": "Tiêu đề email đề xuất lộ trình đào tạo cá nhân hóa",
  "draftBody": "Nội dung bản nháp email gửi nhân sự để HR duyệt"
}`;

  const userPrompt = `NGỮ CẢNH KHO TRI THỨC:
${params.kbContext || 'Thang năng lực 5 cấp. Chênh lệch >= 2 cấp: Ưu tiên CAO, 4 giờ học/tuần trong giờ làm việc. Chênh lệch = 1 cấp: Ưu tiên TRUNG BÌNH. Tài trợ 100% lệ phí thi chứng chỉ AWS, CKA, PSM, Google Cloud, ISTQB.'}

PHẠM VI PHÂN TÍCH: ${params.scopeLabel}

DANH SÁCH KHOẢNG TRỐNG KỸ NĂNG THỰC TẾ:
${params.gapsText || 'Hiện chưa ghi nhận khoảng trống kỹ năng nào.'}

SỐ LIỆU TRAINING ROI THỰC TẾ:
${params.roiSummaryText || 'Chưa có bản ghi Training ROI.'}`;

  return { systemPrompt, userPrompt };
}
