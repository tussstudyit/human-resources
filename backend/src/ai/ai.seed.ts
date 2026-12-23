export interface SeedKnowledgeDoc {
  sourceCode: string;
  title: string;
  category: string;
  audience: 'PUBLIC' | 'INTERNAL' | 'HR_ONLY';
  content: string;
}

export interface SeedFaq {
  question: string;
  answer: string;
  category: string;
  audience: 'PUBLIC' | 'INTERNAL' | 'HR_ONLY';
  keywords: string[];
}

export const INITIAL_KNOWLEDGE_DOCS: SeedKnowledgeDoc[] = [
  {
    sourceCode: 'KB-RECRUIT-01',
    title: 'Quy trình Tuyển dụng Bán tự động & Thẩm định CV bằng Local LLM (ATS)',
    category: 'RECRUITMENT_PUBLIC',
    audience: 'PUBLIC',
    content: `Hệ thống tuyển dụng UpCareer áp dụng quy trình thẩm định hồ sơ minh bạch theo mô hình Bán tự động (Human-in-the-loop) sử dụng mô hình ngôn ngữ lớn nội bộ (Local LLM) kết hợp khung tiêu chí Rubric có phiên bản:
1. Tiếp nhận hồ sơ: Ứng viên nộp CV định dạng PDF trực tiếp trên Cổng Việc làm IT UpCareer mà không bắt buộc tạo tài khoản trước.
2. Phân tích bằng chứng (Evidence Extraction): Mô hình Local LLM trích xuất kỹ năng, kinh nghiệm làm việc có mốc thời gian cụ thể và các đoạn trích dẫn nguyên văn từ CV. Hệ thống không tự suy diễn kỹ năng ngoài văn bản.
3. Khung điểm Rubric tiêu chuẩn (100 điểm): Kỹ năng chuyên môn cốt lõi (40 điểm), Dự án thực tế (30 điểm), Kinh nghiệm vận hành Production (20 điểm), và Kỷ luật kỹ thuật / Testing / CI-CD (10 điểm).
4. Duyệt bán tự động bởi HR: Kết quả chấm từ AI chỉ là bản đề xuất có dẫn chứng. Chuyên viên Tuyển dụng HR bắt buộc kiểm tra đối chiếu đoạn trích và bấm "Duyệt kết quả" trước khi hệ thống gửi thư mời phỏng vấn Google Meet (WF_05) hoặc lưu hồ sơ vào Kho Nhân tài Talent Pool (WF_06).
5. Quyền riêng tư ứng viên: Mọi dữ liệu CV được lưu trữ nội bộ, ẩn email khi đưa qua mô hình phân tích và có thể yêu cầu cập nhật hoặc xóa bất cứ lúc nào.`,
  },
  {
    sourceCode: 'KB-ONBOARD-01',
    title: 'Cẩm nang Hội nhập Nhân sự Mới (Onboarding) & Cấp phát Tài khoản IT',
    category: 'ONBOARDING',
    audience: 'INTERNAL',
    content: `Quy định hội nhập tuần đầu tiên dành cho Nhân viên mới tại UpCareer:
1. Danh mục 4 nhiệm vụ bắt buộc trong 5 ngày làm việc đầu tiên:
   - Nhiệm vụ 1 (Hành chính): Hoàn thiện hồ sơ nhân sự, CCCD, tài khoản ngân hàng nhận lương và người liên hệ khẩn cấp.
   - Nhiệm vụ 2 (IT Provisioning - WF_07): Khi nhân viên đánh dấu mục nhận tài khoản công ty, hệ thống tự động cấp phát Email doanh nghiệp (@upcareer.vn), tài khoản Slack (#tech-team), quyền truy cập dự án Jira và GitHub nội bộ.
   - Nhiệm vụ 3 (Đào tạo định hướng): Gặp gỡ HR Mentor đồng hành và nắm vững quy chế thử việc 2 tháng (hưởng 85%–100% lương thỏa thuận tùy vị trí).
   - Nhiệm vụ 4 (Bảo mật): Thiết lập xác thực 2 lớp (2FA), SSH Key và VPN nội bộ.
2. Mốc kiểm tra tiến độ ngày thứ 3 (First-Week Check-in - WF_08): Vào ngày làm việc thứ 3, hệ thống rà soát tiến độ hoàn thành checklist. Nếu đạt dưới 50%, HR Mentor sẽ nhận thông báo để hỗ trợ tháo gỡ vướng mắc kịp thời cho nhân viên mới.`,
  },
  {
    sourceCode: 'KB-BENEFITS-01',
    title: 'Chính sách Phúc lợi, Nghỉ phép & Chăm sóc Tinh thần Chống Kiệt sức (Wellbeing)',
    category: 'BENEFITS',
    audience: 'INTERNAL',
    content: `Chính sách đãi ngộ và chăm sóc sức khỏe toàn diện cho Nhân sự chính thức tại UpCareer:
1. Chế độ nghỉ phép & Làm việc linh hoạt:
   - 12 ngày phép năm tiêu chuẩn hưởng nguyên lương (cộng thêm 1 ngày cho mỗi 3 năm thâm niên).
   - Đặc quyền 03 ngày phép Sức khỏe Tinh thần (Mental Health Day) mỗi năm hưởng 100% lương, không cần giấy khám bệnh, chỉ cần đăng ký trước tối thiểu 4 giờ.
   - Chính sách Hybrid Working: Linh hoạt làm việc từ xa (Remote) tối đa 2 ngày/tuần đối với khối Kỹ thuật & Sản phẩm sau khi hoàn thành thử việc.
   - Happy Friday hàng tuần vào 16:00 chiều thứ Sáu và ngân sách gắn kết đội nhóm (Team Building) hàng quý.
2. Khung can thiệp Phúc lợi Bán tự động từ Khảo sát Nhịp đập (Pulse Survey - WF_01 & WF_02):
   - Mức Rủi ro Thấp / Căng thẳng nhẹ (Sentiment >= -0.3 hoặc điểm eNPS 5–6): Đề xuất gói "COFFEE_VOUCHER" (E-Voucher Highlands/Starbucks & nghỉ ngơi nửa ngày Half-day Rest).
   - Mức Quá tải khối lượng công việc (Sentiment từ -0.69 đến -0.31 hoặc phản ánh quá tải Sprint): Đề xuất gói "WORKLOAD_RELIEF" (Điều phối cân bằng lại backlog Sprint cùng Tech Lead & tài liệu thực hành Mindfulness).
   - Mức Rủi ro Kiệt sức Cao / Khẩn cấp (Sentiment <= -0.7 hoặc điểm eNPS <= 4): Đề xuất gói "COUNSELING_CHAT" (Buổi lắng nghe 1-on-1 bảo mật tuyệt đối với HR Lead hoặc chuyên gia tâm lý đối tác).
   - Lưu ý quan trọng: Mọi gói can thiệp do AI đề xuất đều được đưa vào Hàng đợi Chờ HR duyệt (Bán tự động) để HR xem xét ngữ cảnh tế nhị trước khi gửi thư hỗ trợ tới nhân viên.`,
  },
  {
    sourceCode: 'KB-TRAINING-01',
    title: 'Khung Năng lực Kỹ sư IT (Skill Matrix) & Chính sách Tài trợ Chứng chỉ',
    category: 'TRAINING_MATRIX',
    audience: 'INTERNAL',
    content: `Quy định đào tạo, đánh giá khoảng trống kỹ năng (Skill Gap) và tài trợ chứng chỉ chuyên môn tại UpCareer:
1. Thang đo Khung năng lực 5 cấp độ:
   - Cấp 1 (Beginner): Hiểu kiến thức nền tảng, cần hướng dẫn sát sao.
   - Cấp 2 (Junior): Thực hiện độc lập các tác vụ tiêu chuẩn trong Sprint.
   - Cấp 3 (Intermediate / Mid-level): Làm chủ module, tối ưu hiệu năng và review code cơ bản.
   - Cấp 4 (Senior): Thiết kế kiến trúc hệ thống phân tán, xử lý sự cố Production phức tạp và dẫn dắt kỹ thuật.
   - Cấp 5 (Principal / Lead): Định hình tiêu chuẩn công nghệ toàn công ty và huấn luyện đội ngũ.
2. Phân tích Skill Gap & Đề xuất khóa học (WF_11):
   - Khi khoảng cách giữa Cấp mục tiêu (Required Level) và Cấp hiện tại (Current Level) >= 2 cấp độ: Xếp mức Ưu tiên CAO (HIGH/CRITICAL), ưu tiên phân bổ 4 giờ học tập/tuần trong giờ làm việc trên Coursera/Udemy Business.
   - Khi khoảng cách = 1 cấp độ: Xếp mức Ưu tiên TRUNG BÌNH (MEDIUM), khuyến khích hoàn thành khóa học bổ trợ trong quý.
3. Chính sách Tài trợ 100% Chứng chỉ Quốc tế & Gia hạn (WF_10):
   - Công ty tài trợ 100% lệ phí thi lần đầu và phí gia hạn đối với các chứng chỉ chiến lược: AWS Solutions Architect, Certified Kubernetes Administrator (CKA), Professional Scrum Master (PSM), Google Cloud Architect, ISTQB.
   - Hệ thống quét hạn chứng chỉ hàng ngày: Nhắc nhở tiêu chuẩn trước 30 ngày hết hạn và cảnh báo khẩn cấp khi còn dưới 7 ngày (sau khi HR duyệt lệnh nhắc hạn bán tự động).`,
  },
  {
    sourceCode: 'KB-PERF-01',
    title: 'Quy chế Đánh giá Hiệu suất KPI & Phản hồi Đa chiều 360 Độ',
    category: 'PERFORMANCE',
    audience: 'INTERNAL',
    content: `Quy định đánh giá hiệu suất công việc và phản hồi 360 độ định kỳ tại UpCareer:
1. Chu kỳ đánh giá & Lịch trình tự động (WF_09):
   - Vào ngày 25 hàng tháng (hoặc cuối mỗi Quý), hệ thống gửi đường dẫn định danh cá nhân (Magic Link) tới từng nhân sự chưa hoàn thành tự đánh giá và đánh giá chéo đồng nghiệp.
   - Hạn hoàn thành biểu mẫu đánh giá 360° là 05 ngày làm việc kể từ ngày phát hành Magic Link.
2. Tỷ trọng điểm Hiệu suất Tổng hợp:
   - Kết quả hoàn thành mục tiêu KPI định lượng: chiếm 60% tổng điểm.
   - Đánh giá năng lực chuyên môn & tinh thần hợp tác 360° (Tự đánh giá, Đồng nghiệp, Quản lý trực tiếp): chiếm 40% tổng điểm.
3. Phân quyền bảo mật đánh giá:
   - Nhân viên chỉ truy cập và điền "Biểu Mẫu Tự Đánh Giá 360°" cá nhân, không xem được danh sách tiến độ hay điểm chi tiết của đồng nghiệp khác.
   - Chỉ Quản trị HR và Quản lý cấp cao mới có quyền theo dõi Bảng tổng hợp hiệu suất và phát động gửi nhắc nhở Magic Link.`,
  },
  {
    sourceCode: 'KB-HR-SOP-01',
    title: 'Quy trình Vận hành Chuẩn Dành Riêng Cho HR: Cổng Duyệt Bán Tự Động AI',
    category: 'POLICY',
    audience: 'HR_ONLY',
    content: `Tài liệu nội bộ dành riêng cho Ban Quản trị Nhân sự (HR & Manager) về nguyên tắc vận hành AI Automation Bán tự động:
1. Nguyên tắc Không Tự Động Tuyệt Đối (No Blind Execution):
   - Mọi mô hình LLM nội bộ (Ollama Qwen2.5 + LangChain RAG) đóng vai trò Trợ lý Phân tích & Soạn thảo (Copilot).
   - AI tuyệt đối không tự ý gửi email từ chối ứng viên, không tự ý phát hành gói can thiệp tâm lý nhạy cảm và không tự ý gửi cảnh báo kỷ luật/nhắc hạn chứng chỉ khi chưa có xác nhận của HR.
2. Quy trình 3 bước tại Cổng Duyệt Bán Tự Động:
   - Bước 1: AI thu thập dữ liệu + đối chiếu Kho Tri Thức (Knowledge Base) + sinh bản nháp tiêu đề, nội dung email và gói hành động ở trạng thái "PENDING_APPROVAL".
   - Bước 2: Chuyên viên HR rà soát trích dẫn chính sách, điều chỉnh câu chữ cho phù hợp văn hóa giao tiếp nếu cần.
   - Bước 3: HR bấm "Duyệt & Kích hoạt n8n" -> Hệ thống ghi nhận người duyệt (Audit Trail) và gọi Webhook n8n thực thi gửi Email/Slack/Lịch phỏng vấn.`,
  },
];

export const INITIAL_FAQS: SeedFaq[] = [
  {
    question: 'Ứng tuyển trên UpCareer CV của tôi được chấm điểm như thế nào?',
    answer: 'CV của bạn được hệ thống bóc tách bằng chứng thực tế qua mô hình ngôn ngữ lớn nội bộ (Local LLM) dựa trên 4 nhóm tiêu chí của vị trí ứng tuyển: Kỹ năng chuyên môn (40%), Dự án thực tế (30%), Kinh nghiệm vận hành Production (20%) và Kỷ luật kỹ thuật (10%). Sau đó chuyên viên HR luôn trực tiếp kiểm tra lại các đoạn dẫn chứng và phê duyệt trước khi gửi thư mời phỏng vấn hoặc phản hồi.',
    category: 'RECRUITMENT_PUBLIC',
    audience: 'PUBLIC',
    keywords: ['ứng tuyển', 'cv', 'chấm điểm', 'rubric', 'tuyển dụng', 'phỏng vấn'],
  },
  {
    question: 'Ứng viên có bắt buộc phải đăng ký tài khoản mới nộp được CV không?',
    answer: 'Không bắt buộc. Bạn có thể xem chi tiết tin tuyển dụng trên trang Việc làm IT và bấm "Ứng tuyển ngay" để tải lên CV PDF kèm họ tên, email và số điện thoại. Tài khoản đăng nhập chỉ dành cho Nhân viên nội bộ và Ban Quản trị HR của doanh nghiệp.',
    category: 'RECRUITMENT_PUBLIC',
    audience: 'PUBLIC',
    keywords: ['đăng ký', 'tài khoản', 'nộp cv', 'ứng viên'],
  },
  {
    question: 'Nhân viên chính thức có bao nhiêu ngày phép năm và phép chăm sóc sức khỏe tinh thần (Mental Health Day)?',
    answer: 'Nhân viên chính thức tại UpCareer được hưởng 12 ngày phép năm tiêu chuẩn (cộng thêm 1 ngày cho mỗi 3 năm thâm niên) và đặc quyền thêm 03 ngày phép Mental Health Day mỗi năm hưởng nguyên 100% lương mà không cần giấy khám bệnh — chỉ cần thông báo trước tối thiểu 4 giờ.',
    category: 'BENEFITS',
    audience: 'INTERNAL',
    keywords: ['nghỉ phép', 'phép năm', 'mental health', 'sức khỏe tinh thần', 'lương'],
  },
  {
    question: 'Chính sách làm việc từ xa (Remote / Hybrid Working) của công ty quy định ra sao?',
    answer: 'Sau khi hoàn thành thời gian thử việc 2 tháng, nhân sự khối Kỹ thuật & Sản phẩm được áp dụng chế độ Hybrid Working: linh hoạt làm việc từ xa (Remote) tối đa 02 ngày mỗi tuần, miễn đảm bảo tham gia đầy đủ các buổi họp Daily Standup và tiến độ Sprint.',
    category: 'BENEFITS',
    audience: 'INTERNAL',
    keywords: ['remote', 'hybrid', 'làm từ xa', 'wfH', 'thử việc'],
  },
  {
    question: 'Làm thế nào để nhân viên mới được cấp tài khoản Email công ty, Slack và Jira?',
    answer: 'Nhân viên mới chỉ cần đăng nhập vào mục "Nhiệm Vụ Hội Nhập Của Tôi" (/onboarding) và tick hoàn thành nhiệm vụ "Nhận tài khoản công ty (Email, Jira, Slack, AWS)". Quy trình tự động hóa WF_07 trên n8n sẽ tự động khởi tạo mã nhân viên, Email doanh nghiệp, kênh Slack và quyền Jira ngay lập tức.',
    category: 'ONBOARDING',
    audience: 'INTERNAL',
    keywords: ['tài khoản', 'email', 'slack', 'jira', 'onboarding', 'nhân viên mới'],
  },
  {
    question: 'Công ty có hỗ trợ chi phí thi các chứng chỉ quốc tế như AWS, CKA hay Scrum Master không?',
    answer: 'Có! Theo chính sách KB-TRAINING-01, UpCareer tài trợ 100% lệ phí thi cấp mới lần đầu và chi phí gia hạn đối với các chứng chỉ chuyên môn chiến lược gồm AWS Solutions Architect, Kubernetes (CKA), Scrum Master (PSM), Google Cloud và ISTQB.',
    category: 'TRAINING',
    audience: 'INTERNAL',
    keywords: ['chứng chỉ', 'aws', 'cka', 'scrum', 'tài trợ', 'lệ phí thi', 'đào tạo'],
  },
  {
    question: 'Ý kiến chia sẻ trong Khảo sát Nhịp đập hàng tuần (Pulse Survey) có được bảo mật không?',
    answer: 'Hoàn toàn bảo mật. Nhân viên gửi khảo sát tại trang Gắn kết đời sống (/engagement); chỉ số được tổng hợp ẩn danh cho báo cáo chung và chỉ Ban Nhân sự chuyên trách tiếp nhận đề xuất hỗ trợ 1-on-1 kín đáo nếu bạn đang gặp áp lực hoặc nguy cơ kiệt sức (Burnout). Đồng nghiệp khác tuyệt đối không thể xem nội dung phản hồi của bạn.',
    category: 'BENEFITS',
    audience: 'INTERNAL',
    keywords: ['khảo sát', 'pulse survey', 'bảo mật', 'ẩn danh', 'burnout', 'căng thẳng'],
  },
  {
    question: 'Khi nào cần điền Biểu mẫu Tự đánh giá 360 độ và tỷ trọng tính KPI như thế nào?',
    answer: 'Hệ thống phát hành đường dẫn đánh giá vào ngày 25 hàng tháng (hoặc cuối quý), hạn nộp trong 5 ngày làm việc. Điểm hiệu suất tổng hợp gồm 60% kết quả mục tiêu KPI định lượng và 40% điểm phản hồi năng lực 360 độ.',
    category: 'PERFORMANCE',
    audience: 'INTERNAL',
    keywords: ['360', 'đánh giá', 'kpi', 'magic link', 'hiệu suất'],
  },
  {
    question: 'HR vận hành cơ chế duyệt Bán tự động (Human-in-the-loop) cho các đề xuất của AI như thế nào?',
    answer: 'Khi Local LLM + LangChain phát hiện nhân sự có dấu hiệu căng thẳng qua khảo sát hoặc có khoảng trống kỹ năng / chứng chỉ sắp hết hạn, hệ thống tạo Bản đề xuất chờ duyệt (PENDING_APPROVAL) kèm trích dẫn chính sách KB. HR kiểm tra tại bảng Duyệt Bán Tự Động trên trang Gắn kết hoặc Đào tạo, có thể sửa lại nội dung thư nháp rồi bấm "Duyệt & Kích hoạt" để n8n gửi email chính thức.',
    category: 'POLICY',
    audience: 'HR_ONLY',
    keywords: ['bán tự động', 'duyệt', 'approval', 'hr', 'n8n', 'quy trình duyệt'],
  },
];
