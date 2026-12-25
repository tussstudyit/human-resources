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
    title: 'Quy trình Tuyển dụng & Đánh giá Hồ sơ Ứng viên',
    category: 'RECRUITMENT_PUBLIC',
    audience: 'PUBLIC',
    content: `Hệ thống tuyển dụng UpCareer áp dụng quy trình thẩm định hồ sơ minh bạch theo mô hình bán tự động kết hợp bộ tiêu chí đánh giá chuẩn hóa:
1. Tiếp nhận hồ sơ: Ứng viên nộp CV định dạng PDF trực tiếp trên Cổng Việc làm IT UpCareer mà không bắt buộc tạo tài khoản trước.
2. Phân tích bằng chứng: Trợ Lý UpCareer trích xuất kỹ năng, kinh nghiệm làm việc có mốc thời gian cụ thể và các đoạn dẫn chứng nguyên văn từ CV. Hệ thống không tự suy diễn kỹ năng ngoài văn bản.
3. Khung điểm đánh giá tiêu chuẩn (100 điểm): Kỹ năng chuyên môn cốt lõi (40 điểm), Dự án thực tế (30 điểm), Kinh nghiệm vận hành thực tế (20 điểm), và Chất lượng kỹ thuật / Kiểm thử / Quy trình làm việc (10 điểm).
4. Phê duyệt bởi HR: Kết quả đánh giá từ AI chỉ là bản đề xuất có dẫn chứng. Chuyên viên Tuyển dụng HR luôn trực tiếp kiểm tra đối chiếu và bấm "Duyệt kết quả" trước khi hệ thống gửi thư mời phỏng vấn Google Meet hoặc lưu hồ sơ vào Kho Nhân tài (Talent Pool).
5. Quyền riêng tư ứng viên: Mọi dữ liệu CV được lưu trữ nội bộ bảo mật và ứng viên có thể yêu cầu cập nhật hoặc xóa bất cứ lúc nào.`,
  },
  {
    sourceCode: 'KB-INTERVIEW-01',
    title: 'Hướng dẫn Phỏng vấn Trực tuyến & Quy tắc Ứng xử Ứng viên',
    category: 'RECRUITMENT_PUBLIC',
    audience: 'PUBLIC',
    content: `Hướng dẫn chuẩn bị và quy tắc ứng xử minh bạch dành cho ứng viên tham gia phỏng vấn trực tuyến tại UpCareer:
1. Chuẩn bị thiết bị & không gian trước giờ hẹn 10 phút:
   - Chọn không gian yên tĩnh, ánh sáng chiếu rõ khuôn mặt, tránh ngược sáng.
   - Kiểm tra ổn định kết nối mạng, micro, loa và bật camera xuyên suốt buổi phỏng vấn.
   - Thực hiện kiểm tra thiết bị và xác thực hình ảnh ứng viên trên trang Theo dõi Hồ sơ trước khi vào phòng họp trực tuyến.
2. Nguyên tắc trung thực trong phỏng vấn & bài kiểm tra năng lực:
   - Chỉ duy nhất ứng viên dự tuyển xuất hiện trong khung hình, nghiêm cấm hành vi phỏng vấn hộ hoặc sử dụng người nhắc bài ngoài khung hình.
   - Ứng viên được khuyến khích trình bày rõ quá trình tư duy, kinh nghiệm thực tế và các tình huống từng trực tiếp xử lý.
3. Cấu trúc buổi phỏng vấn tiêu chuẩn (45–60 phút):
   - Phần 1 (10 phút): Giới thiệu bản thân, định hướng nghề nghiệp và xác nhận kỳ vọng vị trí.
   - Phần 2 (30 phút): Trao đổi chuyên môn sâu, phân tích dự án thực tế đã nêu trong CV và giải quyết tình huống.
   - Phần 3 (10–15 phút): Ứng viên đặt câu hỏi về đội ngũ, lộ trình phát triển, văn hóa và chế độ phúc lợi.
4. Thông báo kết quả: Bộ phận Tuyển dụng phản hồi kết quả qua email chính thức trong vòng 03–05 ngày làm việc kể từ ngày hoàn tất vòng phỏng vấn.`,
  },
  {
    sourceCode: 'KB-ONBOARD-01',
    title: 'Cẩm nang Hội nhập Nhân sự Mới (Onboarding) & Cấp phát Tài khoản IT',
    category: 'ONBOARDING',
    audience: 'INTERNAL',
    content: `Quy định hội nhập tuần đầu tiên dành cho Nhân viên mới tại UpCareer:
1. Danh mục 4 nhiệm vụ bắt buộc trong 5 ngày làm việc đầu tiên:
   - Nhiệm vụ 1 (Hành chính): Hoàn thiện hồ sơ nhân sự, CCCD, tài khoản ngân hàng nhận lương và người liên hệ khẩn cấp.
   - Nhiệm vụ 2 (Cấp phát tài khoản IT): Khi nhân viên đánh dấu hoàn thành mục nhận tài khoản công ty, hệ thống tự động cấp phát Email doanh nghiệp (@upcareer.vn), tài khoản Slack (#tech-team), quyền truy cập dự án Jira và GitHub nội bộ.
   - Nhiệm vụ 3 (Đào tạo định hướng): Gặp gỡ HR Mentor đồng hành và nắm vững quy chế thử việc 2 tháng (hưởng 85%–100% lương thỏa thuận tùy vị trí).
   - Nhiệm vụ 4 (Bảo mật): Thiết lập xác thực 2 lớp (2FA), SSH Key và VPN nội bộ.
2. Mốc kiểm tra tiến độ ngày thứ 3: Vào ngày làm việc thứ 3, hệ thống rà soát tiến độ hoàn thành checklist. Nếu đạt dưới 50%, HR Mentor sẽ nhận thông báo để hỗ trợ tháo gỡ vướng mắc kịp thời cho nhân viên mới.`,
  },
  {
    sourceCode: 'KB-ONBOARDING-02',
    title: 'Quy trình Thử việc 60 Ngày & Đánh giá Cột mốc 30–60 Ngày',
    category: 'ONBOARDING',
    audience: 'INTERNAL',
    content: `Quy định quản trị lộ trình thử việc 60 ngày và tiêu chí chuyển sang Hợp đồng Lao động chính thức tại UpCareer:
1. Mốc 30 ngày đầu tiên (Giai đoạn Hòa nhập & Nắm bắt):
   - Nhân sự mới hoàn tất lộ trình hội nhập 30 ngày do HR và Quản lý trực tiếp phê duyệt: nắm vững kiến trúc sản phẩm, quy chuẩn mã nguồn, quy trình Agile/Sprint và hoàn thành tối thiểu 01 đầu việc thực tế có hướng dẫn từ Buddy.
   - Ngày làm việc thứ 25–30: Quản lý trực tiếp cùng HR Mentor tổ chức buổi trao đổi 1-on-1 đánh giá giữa kỳ để ghi nhận thuận lợi, tháo gỡ khó khăn và điều chỉnh mục tiêu tháng thứ hai.
2. Mốc 60 ngày (Giai đoạn Độc lập & Tổng kết Thử việc):
   - Nhân sự mới có khả năng đảm nhiệm độc lập các đầu việc thuộc phạm vi vị trí, phối hợp hiệu quả trong đội nhóm và tuân thủ đầy đủ quy định bảo mật.
   - Ngày làm việc thứ 50–55: Hoàn thành Phiếu Tự đánh giá thử việc và nhận đánh giá từ Quản lý trực tiếp theo 4 nhóm tiêu chí: Chất lượng chuyên môn (40%), Tiến độ & chủ động (25%), Phối hợp đội nhóm (20%), Tuân thủ văn hóa & quy định (15%).
3. Tiêu chí đạt thử việc:
   - Tổng điểm đạt từ 75/100 trở lên: HR trình ký Hợp đồng Lao động chính thức trước ít nhất 05 ngày làm việc khi kết thúc thử việc.
   - Tổng điểm từ 60–74/100: Hội đồng xem xét kế hoạch kèm cặp bổ sung và phản hồi chi tiết bằng văn bản.
   - Mọi đề xuất giao lộ trình 30 ngày hoặc thông báo đánh giá đều được HR rà soát phê duyệt trước khi gửi tới nhân sự.`,
  },
  {
    sourceCode: 'KB-BENEFITS-01',
    title: 'Chính sách Phúc lợi, Nghỉ phép & Chăm sóc Tinh thần (Wellbeing)',
    category: 'BENEFITS',
    audience: 'INTERNAL',
    content: `Chính sách đãi ngộ và chăm sóc sức khỏe toàn diện cho Nhân sự chính thức tại UpCareer:
1. Chế độ nghỉ phép & Làm việc linh hoạt:
   - 12 ngày phép năm tiêu chuẩn hưởng nguyên lương (cộng thêm 1 ngày cho mỗi 3 năm thâm niên).
   - Đặc quyền 03 ngày phép Sức khỏe Tinh thần (Mental Health Day) mỗi năm hưởng 100% lương, không cần giấy khám bệnh, chỉ cần đăng ký trước tối thiểu 4 giờ.
   - Chính sách Hybrid Working: Linh hoạt làm việc từ xa (Remote) tối đa 2 ngày/tuần đối với khối Kỹ thuật & Sản phẩm sau khi hoàn thành thử việc.
   - Happy Friday hàng tuần vào 16:00 chiều thứ Sáu và ngân sách gắn kết đội nhóm (Team Building) hàng quý.
2. Khung hỗ trợ Phúc lợi từ Khảo sát Nhịp đập hàng tuần (Pulse Survey):
   - Mức căng thẳng nhẹ (điểm hài lòng 5–6): Đề xuất gói Coffee Voucher (E-Voucher Highlands/Starbucks & nghỉ ngơi nửa ngày Half-day Rest).
   - Mức quá tải khối lượng công việc: Đề xuất gói Giảm tải công việc (Điều phối cân bằng lại đầu việc cùng Tech Lead & tài liệu cân bằng công việc).
   - Mức rủi ro kiệt sức cao / khẩn cấp (điểm hài lòng <= 4): Đề xuất gói Tư vấn 1-on-1 bảo mật tuyệt đối với HR Lead hoặc chuyên gia tâm lý đối tác.
   - Lưu ý quan trọng: Mọi gói hỗ trợ do Trợ Lý UpCareer đề xuất đều được đưa vào Hàng đợi Chờ HR duyệt để HR xem xét ngữ cảnh tế nhị trước khi gửi thư hỗ trợ tới nhân viên.`,
  },
  {
    sourceCode: 'KB-TRAINING-01',
    title: 'Khung Năng lực Kỹ sư IT & Chính sách Tài trợ Chứng chỉ',
    category: 'TRAINING_MATRIX',
    audience: 'INTERNAL',
    content: `Quy định đào tạo, đánh giá khoảng trống kỹ năng và tài trợ chứng chỉ chuyên môn tại UpCareer:
1. Thang đo Khung năng lực 5 cấp độ:
   - Cấp 1 (Beginner): Hiểu kiến thức nền tảng, cần hướng dẫn sát sao.
   - Cấp 2 (Junior): Thực hiện độc lập các tác vụ tiêu chuẩn trong Sprint.
   - Cấp 3 (Intermediate / Mid-level): Làm chủ module, tối ưu hiệu năng và review code cơ bản.
   - Cấp 4 (Senior): Thiết kế kiến trúc hệ thống phân tán, xử lý sự cố vận hành phức tạp và dẫn dắt kỹ thuật.
   - Cấp 5 (Principal / Lead): Định hình tiêu chuẩn công nghệ toàn công ty và huấn luyện đội ngũ.
2. Phân tích khoảng trống kỹ năng & Đề xuất khóa học:
   - Khi khoảng cách giữa Cấp mục tiêu và Cấp hiện tại >= 2 cấp độ: Xếp mức Ưu tiên CAO, phân bổ 4 giờ học tập/tuần trong giờ làm việc trên Coursera/Udemy Business.
   - Khi khoảng cách = 1 cấp độ: Xếp mức Ưu tiên TRUNG BÌNH, khuyến khích hoàn thành khóa học bổ trợ trong quý.
3. Chính sách Tài trợ 100% Chứng chỉ Quốc tế & Gia hạn:
   - Công ty tài trợ 100% lệ phí thi lần đầu và phí gia hạn đối với các chứng chỉ chiến lược: AWS Solutions Architect, Certified Kubernetes Administrator (CKA), Professional Scrum Master (PSM), Google Cloud Architect, ISTQB.
   - Hệ thống theo dõi hạn chứng chỉ định kỳ: Nhắc nhở tiêu chuẩn trước 30 ngày hết hạn và cảnh báo sớm khi còn dưới 7 ngày sau khi HR phê duyệt.
4. Đánh giá Hiệu quả Đầu tư Đào tạo (Training ROI):
   - Mỗi chương trình đào tạo được đo lường tỷ suất hoàn vốn ROI = ((Giá trị mang lại - Chi phí đào tạo) / Chi phí đào tạo) x 100% nhằm tối ưu ngân sách học tập hàng quý.`,
  },
  {
    sourceCode: 'KB-PERF-01',
    title: 'Quy chế Đánh giá Hiệu suất KPI & Phản hồi Đa chiều 360 Độ',
    category: 'PERFORMANCE',
    audience: 'INTERNAL',
    content: `Quy định đánh giá hiệu suất công việc và phản hồi 360 độ định kỳ tại UpCareer:
1. Chu kỳ đánh giá & Lịch trình nhắc nhở:
   - Vào ngày 25 hàng tháng (hoặc cuối mỗi Quý), hệ thống gửi đường dẫn định danh cá nhân (Magic Link) tới từng nhân sự chưa hoàn thành tự đánh giá và đánh giá chéo đồng nghiệp.
   - Hạn hoàn thành biểu mẫu đánh giá 360° là 05 ngày làm việc kể từ ngày phát hành đường dẫn.
2. Tỷ trọng điểm Hiệu suất Tổng hợp:
   - Kết quả hoàn thành mục tiêu KPI định lượng: chiếm 60% tổng điểm.
   - Đánh giá năng lực chuyên môn & tinh thần hợp tác 360° (Tự đánh giá, Đồng nghiệp, Quản lý trực tiếp): chiếm 40% tổng điểm.
3. Phân quyền bảo mật đánh giá:
   - Nhân viên chỉ truy cập và điền "Biểu Mẫu Tự Đánh Giá 360°" cá nhân, không xem được danh sách tiến độ hay điểm chi tiết của đồng nghiệp khác.
   - Chỉ Quản trị HR và Quản lý cấp cao mới có quyền theo dõi Bảng tổng hợp hiệu suất và gửi nhắc nhở hoàn thành đánh giá.`,
  },
  {
    sourceCode: 'KB-PERF-02',
    title: 'Thang Xếp loại Hiệu suất KPI & Kế hoạch Cải thiện Năng lực (IDP/PIP)',
    category: 'PERFORMANCE',
    audience: 'INTERNAL',
    content: `Quy định thang xếp loại hiệu suất cuối kỳ và lộ trình phát triển năng lực sau đánh giá 360° tại UpCareer:
1. Thang xếp loại Hiệu suất Tổng hợp 5 bậc (dựa trên điểm tổng hợp 60% KPI + 40% phản hồi 360°):
   - Hạng A+ (Xuất sắc — từ 95% trở lên): Vượt trội toàn diện, ưu tiên đề cử thăng tiến, thưởng hiệu suất mức cao nhất (1.5x) và tài trợ hội thảo chuyên sâu.
   - Hạng A (Vượt kỳ vọng — 85% đến 94%): Hoàn thành xuất sắc mục tiêu, thưởng hiệu suất mức tiêu chuẩn cao (1.2x) và xem xét điều chỉnh bậc lương trong kỳ review 6 tháng.
   - Hạng B (Đạt chuẩn — 75% đến 84%): Đáp ứng tốt yêu cầu công việc, hưởng đầy đủ chế độ thưởng hiệu suất cơ bản (1.0x) và lập Kế hoạch Phát triển Cá nhân (IDP) cho quý tiếp theo.
   - Hạng C (Cần cải thiện — 65% đến 74%): Có điểm chưa đạt ở một số mục tiêu trọng yếu; Quản lý trực tiếp và HR cùng nhân sự xây dựng Kế hoạch Bồi dưỡng Năng lực 30–60 ngày kèm khóa học bổ trợ.
   - Hạng D (Không đạt — dưới 65%): Áp dụng Kế hoạch Cải thiện Hiệu suất có giám sát (PIP 60 ngày) với mục tiêu đo lường hàng tuần và hỗ trợ kèm cặp 1-on-1.
2. Nguyên tắc phản hồi xây dựng:
   - Bản tổng hợp nhận xét 360° do Trợ Lý UpCareer biên soạn chỉ là tài liệu tham khảo cho Quản lý và HR.
   - Mọi kế hoạch cải thiện năng lực hoặc thư trao đổi kết quả đánh giá đều phải được HR và Quản lý trực tiếp rà soát, chỉnh sửa ngữ điệu phù hợp và phê duyệt trước khi gửi tới nhân sự.`,
  },
  {
    sourceCode: 'KB-SECURITY-01',
    title: 'Quy định Bảo mật Hồ sơ Ứng viên, Dữ liệu Nhân sự & An toàn Thông tin',
    category: 'POLICY',
    audience: 'INTERNAL',
    content: `Quy định bảo vệ dữ liệu cá nhân, hồ sơ ứng viên và an toàn thông tin nội bộ tại UpCareer:
1. Phân loại mức độ bảo mật dữ liệu:
   - Mức Công khai (PUBLIC): Tin tuyển dụng, quy trình ứng tuyển, hướng dẫn phỏng vấn và giới thiệu văn hóa doanh nghiệp.
   - Mức Nội bộ (INTERNAL): Quy chế nghỉ phép, phúc lợi, cẩm nang hội nhập, khung năng lực, tài liệu đào tạo và quy định đánh giá hiệu suất.
   - Mức Mật Nhân sự (HR_ONLY): Hồ sơ CV ứng viên, thông tin CCCD, tài khoản ngân hàng, mức lương, kết quả khảo sát sức khỏe tinh thần và quy trình phê duyệt nội bộ của HR.
2. Nghĩa vụ bảo mật của nhân sự & cán bộ tuyển dụng:
   - Tuyệt đối không sao chép, chụp màn hình hoặc chia sẻ CV ứng viên, bảng lương hay nhận xét 360° ra ngoài phạm vi người có thẩm quyền.
   - Bắt buộc bật xác thực 2 lớp (2FA) trên email công ty, GitHub và các công cụ quản trị; luôn khóa màn hình khi rời khỏi vị trí làm việc.
3. Quyền riêng tư & thời gian lưu trữ hồ sơ:
   - Hồ sơ ứng viên chỉ phục vụ mục đích tuyển dụng và lưu trữ trong Kho Nhân tài tối đa 12 tháng khi có sự đồng ý của ứng viên.
   - Ứng viên và nhân viên có quyền yêu cầu tra cứu, chỉnh sửa hoặc xóa dữ liệu cá nhân thông qua Bộ phận Nhân sự trong vòng 05 ngày làm việc.`,
  },
  {
    sourceCode: 'KB-HR-SOP-01',
    title: 'Quy trình Phê duyệt Đề xuất Nhân sự Dành Riêng Cho HR',
    category: 'POLICY',
    audience: 'HR_ONLY',
    content: `Tài liệu nội bộ dành riêng cho Ban Quản trị Nhân sự (HR & Manager) về nguyên tắc kiểm duyệt các đề xuất tự động:
1. Nguyên tắc Kiểm soát bởi Con người:
   - Trợ Lý UpCareer đóng vai trò trợ lý phân tích và soạn thảo bản nháp hỗ trợ đội ngũ HR.
   - Hệ thống tuyệt đối không tự ý gửi email từ chối ứng viên, không tự ý phát hành gói hỗ trợ tâm lý nhạy cảm, không tự ý gửi thư nhắc đánh giá 360° hay nhắc hạn chứng chỉ khi chưa có xác nhận của HR.
2. Quy trình 3 bước tại Cổng Duyệt Đề Xuất:
   - Bước 1: Trợ Lý UpCareer tổng hợp thông tin, đối chiếu chính sách nội bộ và soạn sẵn tiêu đề, nội dung email ở trạng thái chờ phê duyệt.
   - Bước 2: Chuyên viên HR rà soát nội dung trích dẫn, chỉnh sửa câu chữ cho phù hợp với từng nhân sự nếu cần.
   - Bước 3: HR bấm "Duyệt & Gửi Email" để hệ thống ghi nhận lịch sử phê duyệt và gửi thông báo chính thức.
3. Phạm vi áp dụng bán tự động:
   - Tuyển dụng: Duyệt thư mời phỏng vấn hoặc phản hồi ứng viên.
   - Hội nhập: Duyệt lộ trình hội nhập 30 ngày, lệnh cấp phát tài khoản IT và thư nhắc tiến độ tuần đầu.
   - Hiệu suất: Duyệt bản tóm tắt 360°, kế hoạch cải thiện năng lực và thư nhắc nộp biểu mẫu đánh giá.
   - Đào tạo & Gắn kết: Duyệt lộ trình khóa học Skill Gap, cảnh báo gia hạn chứng chỉ và gói chăm sóc tinh thần Wellbeing.`,
  },
];

export const INITIAL_FAQS: SeedFaq[] = [
  // ===================== PUBLIC FAQs (7) =====================
  {
    question: 'Ứng tuyển trên UpCareer CV của tôi được chấm điểm như thế nào?',
    answer: 'CV của bạn được Trợ Lý UpCareer phân tích dựa trên 4 nhóm tiêu chí của vị trí ứng tuyển: Kỹ năng chuyên môn (40%), Dự án thực tế (30%), Kinh nghiệm vận hành thực tế (20%) và Chất lượng kỹ thuật (10%). Sau đó chuyên viên HR luôn trực tiếp kiểm tra lại các đoạn dẫn chứng và phê duyệt trước khi gửi thư mời phỏng vấn hoặc phản hồi.',
    category: 'RECRUITMENT_PUBLIC',
    audience: 'PUBLIC',
    keywords: ['ứng tuyển', 'cv', 'chấm điểm', 'tuyển dụng', 'phỏng vấn'],
  },
  {
    question: 'Ứng viên có bắt buộc phải đăng ký tài khoản mới nộp được CV không?',
    answer: 'Không bắt buộc. Bạn có thể xem chi tiết tin tuyển dụng trên trang Việc làm IT và bấm "Ứng tuyển ngay" để tải lên CV PDF kèm họ tên, email và số điện thoại. Tài khoản đăng nhập chỉ dành cho Nhân viên nội bộ và Ban Quản trị HR của doanh nghiệp.',
    category: 'RECRUITMENT_PUBLIC',
    audience: 'PUBLIC',
    keywords: ['đăng ký', 'tài khoản', 'nộp cv', 'ứng viên'],
  },
  {
    question: 'Ứng viên cần chuẩn bị gì trước khi tham gia phỏng vấn trực tuyến tại UpCareer?',
    answer: 'Theo Hướng dẫn Phỏng vấn Trực tuyến, ứng viên nên có mặt trước 10 phút tại không gian yên tĩnh, ánh sáng chiếu rõ khuôn mặt, kiểm tra ổn định mạng, micro và camera. Trong suốt buổi phỏng vấn cần bật camera và đảm bảo chỉ có duy nhất ứng viên trong khung hình.',
    category: 'RECRUITMENT_PUBLIC',
    audience: 'PUBLIC',
    keywords: ['phỏng vấn trực tuyến', 'online', 'camera', 'chuẩn bị', 'ứng xử'],
  },
  {
    question: 'Buổi phỏng vấn tại UpCareer thường kéo dài bao lâu và gồm những phần nào?',
    answer: 'Một buổi phỏng vấn trực tuyến tiêu chuẩn kéo dài 45–60 phút gồm 3 phần: Giới thiệu bản thân & kỳ vọng vị trí (10 phút), Trao đổi chuyên môn sâu & phân tích dự án thực tế trong CV (30 phút), và phần Ứng viên đặt câu hỏi về đội ngũ, lộ trình phát triển, văn hóa công ty (10–15 phút).',
    category: 'RECRUITMENT_PUBLIC',
    audience: 'PUBLIC',
    keywords: ['thời lượng phỏng vấn', 'cấu trúc phỏng vấn', 'vòng phỏng vấn', 'ứng viên'],
  },
  {
    question: 'Sau khi nộp CV hoặc phỏng vấn, bao lâu ứng viên sẽ nhận được phản hồi?',
    answer: 'Bạn có thể theo dõi tiến độ thẩm định hồ sơ trực tiếp tại trang Theo dõi Hồ sơ. Sau khi hoàn tất vòng phỏng vấn, Bộ phận Tuyển dụng sẽ gửi thông báo kết quả chính thức qua email trong vòng 03 đến 05 ngày làm việc.',
    category: 'RECRUITMENT_PUBLIC',
    audience: 'PUBLIC',
    keywords: ['kết quả', 'phản hồi', 'bao lâu', 'theo dõi hồ sơ'],
  },
  {
    question: 'Hồ sơ CV của ứng viên nộp lên UpCareer có được bảo mật không?',
    answer: 'Có. Toàn bộ thông tin và tệp CV của ứng viên được lưu trữ nội bộ bảo mật, chỉ phục vụ quy trình tuyển dụng và không chia sẻ cho bên thứ ba. Ứng viên có quyền yêu cầu cập nhật hoặc xóa hồ sơ cá nhân bất cứ lúc nào thông qua Bộ phận Nhân sự.',
    category: 'RECRUITMENT_PUBLIC',
    audience: 'PUBLIC',
    keywords: ['bảo mật cv', 'quyền riêng tư', 'dữ liệu ứng viên', 'xóa hồ sơ'],
  },
  {
    question: 'Nếu chưa trúng tuyển đợt này, hồ sơ của tôi có được lưu vào Kho Nhân tài không?',
    answer: 'Khi có sự đồng ý của ứng viên, hồ sơ tiềm năng sẽ được lưu trữ tối đa 12 tháng trong Kho Nhân tài (Talent Pool) để Bộ phận Tuyển dụng ưu tiên liên hệ khi có vị trí mới phù hợp với kỹ năng và định hướng của bạn.',
    category: 'RECRUITMENT_PUBLIC',
    audience: 'PUBLIC',
    keywords: ['talent pool', 'kho nhân tài', 'chưa trúng tuyển', 'lưu hồ sơ'],
  },

  // ===================== INTERNAL FAQs (16) =====================
  {
    question: 'Nhân viên chính thức có bao nhiêu ngày phép năm và phép chăm sóc sức khỏe tinh thần (Mental Health Day)?',
    answer: 'Nhân viên chính thức tại UpCareer được hưởng 12 ngày phép năm tiêu chuẩn (cộng thêm 1 ngày cho mỗi 3 năm thâm niên) và đặc quyền thêm 03 ngày phép Mental Health Day mỗi năm hưởng nguyên 100% lương mà không cần giấy khám bệnh — chỉ cần thông báo trước tối thiểu 4 giờ.',
    category: 'BENEFITS',
    audience: 'INTERNAL',
    keywords: ['nghỉ phép', 'phép năm', 'mental health', 'sức khỏe tinh thần', 'lương'],
  },
  {
    question: 'Chính sách làm việc từ xa (Remote / Hybrid Working) của công ty quy định ra sao?',
    answer: 'Sau khi hoàn thành thời gian thử việc 2 tháng, nhân sự khối Kỹ thuật & Sản phẩm được áp dụng chế độ Hybrid Working: linh hoạt làm việc từ xa (Remote) tối đa 02 ngày mỗi tuần, miễn đảm bảo tham gia đầy đủ các buổi họp định kỳ và tiến độ công việc.',
    category: 'BENEFITS',
    audience: 'INTERNAL',
    keywords: ['remote', 'hybrid', 'làm từ xa', 'wfh', 'thử việc'],
  },
  {
    question: 'Làm thế nào để nhân viên mới được cấp tài khoản Email công ty, Slack và Jira?',
    answer: 'Nhân viên mới chỉ cần đăng nhập vào mục "Nhiệm Vụ Hội Nhập Của Tôi" và đánh dấu hoàn thành nhiệm vụ "Nhận tài khoản công ty (Email, Jira, Slack, AWS)". Hệ thống sẽ ghi nhận và cấp phát mã nhân viên, Email doanh nghiệp, kênh Slack và quyền truy cập Jira theo quy chế hội nhập.',
    category: 'ONBOARDING',
    audience: 'INTERNAL',
    keywords: ['tài khoản', 'email', 'slack', 'jira', 'onboarding', 'nhân viên mới'],
  },
  {
    question: '4 nhiệm vụ bắt buộc trong tuần đầu tiên hội nhập của nhân viên mới là gì?',
    answer: 'Trong 5 ngày làm việc đầu tiên, nhân viên mới cần hoàn tất 4 nhóm việc: (1) Hoàn thiện hồ sơ hành chính, CCCD và tài khoản ngân hàng; (2) Nhận bộ tài khoản IT doanh nghiệp; (3) Gặp gỡ HR Mentor định hướng văn hóa & quy chế thử việc; (4) Cài đặt bảo mật 2FA, SSH Key và VPN nội bộ.',
    category: 'ONBOARDING',
    audience: 'INTERNAL',
    keywords: ['tuần đầu', 'checklist', 'nhiệm vụ hội nhập', '2fa', 'vpn'],
  },
  {
    question: 'Nếu sau 3 ngày đầu tiến độ hội nhập đạt dưới 50% thì chuyện gì sẽ xảy ra?',
    answer: 'Vào ngày làm việc thứ 3, hệ thống rà soát tiến độ checklist hội nhập. Nếu tỷ lệ hoàn thành dưới 50%, HR Mentor sẽ nhận thông báo nhắc nhở để chủ động liên hệ, hỗ trợ tháo gỡ vướng mắc thiết bị hoặc quy trình giúp nhân viên mới bắt nhịp kịp thời.',
    category: 'ONBOARDING',
    audience: 'INTERNAL',
    keywords: ['ngày thứ 3', 'dưới 50%', 'hr mentor', 'nhắc tiến độ', 'check-in'],
  },
  {
    question: 'Thời gian thử việc là bao lâu và điều kiện để ký Hợp đồng Lao động chính thức là gì?',
    answer: 'Thời gian thử việc tiêu chuẩn là 60 ngày (2 tháng), hưởng 85%–100% lương thỏa thuận tùy vị trí. Nhân sự được đánh giá giữa kỳ vào ngày thứ 30 và tổng kết vào ngày thứ 50–55 theo 4 tiêu chí. Tổng điểm từ 75/100 trở lên sẽ đủ điều kiện ký Hợp đồng Lao động chính thức.',
    category: 'ONBOARDING',
    audience: 'INTERNAL',
    keywords: ['thử việc', '60 ngày', '30 ngày', 'hợp đồng chính thức', 'đánh giá thử việc'],
  },
  {
    question: 'Công ty có hỗ trợ chi phí thi các chứng chỉ quốc tế như AWS, CKA hay Scrum Master không?',
    answer: 'Có! Theo Chính sách Đào tạo & Tài trợ Chứng chỉ, UpCareer tài trợ 100% lệ phí thi cấp mới lần đầu và chi phí gia hạn đối với các chứng chỉ chuyên môn chiến lược gồm AWS Solutions Architect, Kubernetes (CKA), Scrum Master (PSM), Google Cloud và ISTQB.',
    category: 'TRAINING',
    audience: 'INTERNAL',
    keywords: ['chứng chỉ', 'aws', 'cka', 'scrum', 'tài trợ', 'lệ phí thi', 'đào tạo'],
  },
  {
    question: 'Khung năng lực kỹ sư IT của UpCareer có mấy cấp độ và khi nào được cấp giờ tự học?',
    answer: 'Khung năng lực kỹ thuật gồm 5 cấp độ từ Cấp 1 (Beginner) đến Cấp 5 (Principal/Lead). Khi khoảng cách kỹ năng giữa mức mục tiêu và mức hiện tại từ 2 cấp độ trở lên (Ưu tiên CAO), nhân sự được phân bổ 4 giờ học tập mỗi tuần trong giờ làm việc trên Coursera hoặc Udemy Business.',
    category: 'TRAINING_MATRIX',
    audience: 'INTERNAL',
    keywords: ['khung năng lực', '5 cấp độ', 'skill gap', '4 giờ học', 'coursera', 'udemy'],
  },
  {
    question: 'Hệ thống nhắc gia hạn chứng chỉ chuyên môn trước bao nhiêu ngày?',
    answer: 'Hệ thống theo dõi hạn hiệu lực chứng chỉ định kỳ: phát nhắc nhở tiêu chuẩn trước 30 ngày hết hạn để nhân sự chủ động ôn tập và phát cảnh báo khẩn cấp khi còn từ 7 ngày trở xuống (mọi thông báo đều qua bước kiểm duyệt của HR trước khi gửi).',
    category: 'TRAINING',
    audience: 'INTERNAL',
    keywords: ['hết hạn chứng chỉ', 'gia hạn', '30 ngày', '7 ngày', 'nhắc nhở'],
  },
  {
    question: 'Ý kiến chia sẻ trong Khảo sát Nhịp đập hàng tuần (Pulse Survey) có được bảo mật không?',
    answer: 'Hoàn toàn bảo mật. Nhân viên gửi khảo sát tại mục Gắn kết đời sống; chỉ số được tổng hợp ẩn danh cho báo cáo chung và chỉ Ban Nhân sự chuyên trách tiếp nhận đề xuất hỗ trợ 1-on-1 kín đáo nếu bạn đang gặp áp lực hoặc nguy cơ kiệt sức. Đồng nghiệp khác tuyệt đối không thể xem nội dung phản hồi của bạn.',
    category: 'BENEFITS',
    audience: 'INTERNAL',
    keywords: ['khảo sát', 'pulse survey', 'bảo mật', 'ẩn danh', 'burnout', 'căng thẳng'],
  },
  {
    question: 'Các gói chăm sóc tinh thần Wellbeing gồm những mức hỗ trợ nào?',
    answer: 'Tùy mức độ căng thẳng ghi nhận từ khảo sát, HR có thể phê duyệt 3 gói hỗ trợ: Gói Coffee Voucher & nghỉ phục hồi nửa ngày (căng thẳng nhẹ), Gói Giảm tải công việc phối hợp cùng Tech Lead điều phối lại backlog (quá tải Sprint), và Gói Tư vấn 1-on-1 bảo mật với HR Lead hoặc chuyên gia tâm lý (rủi ro kiệt sức cao).',
    category: 'BENEFITS',
    audience: 'INTERNAL',
    keywords: ['wellbeing', 'coffee voucher', 'giảm tải', 'tư vấn 1-on-1', 'kiệt sức'],
  },
  {
    question: 'Khi nào cần điền Biểu mẫu Tự đánh giá 360 độ và tỷ trọng tính KPI như thế nào?',
    answer: 'Hệ thống phát hành đường dẫn đánh giá vào ngày 25 hàng tháng (hoặc cuối quý), hạn nộp trong 5 ngày làm việc. Điểm hiệu suất tổng hợp gồm 60% kết quả mục tiêu KPI định lượng và 40% điểm phản hồi năng lực 360 độ.',
    category: 'PERFORMANCE',
    audience: 'INTERNAL',
    keywords: ['360', 'đánh giá', 'kpi', 'magic link', 'hiệu suất'],
  },
  {
    question: 'Thang xếp loại hiệu suất A+, A, B, C, D được tính theo mốc điểm nào?',
    answer: 'Dựa trên điểm tổng hợp (60% KPI + 40% phản hồi 360°): Hạng A+ từ 95% trở lên (thưởng 1.5x), Hạng A từ 85%–94% (thưởng 1.2x), Hạng B từ 75%–84% (thưởng 1.0x), Hạng C từ 65%–74% (cần kế hoạch bồi dưỡng 30–60 ngày), và Hạng D dưới 65% (áp dụng lộ trình PIP 60 ngày có kèm cặp 1-on-1).',
    category: 'PERFORMANCE',
    audience: 'INTERNAL',
    keywords: ['xếp loại', 'hạng a', 'hạng b', 'thưởng hiệu suất', 'pip', 'idp'],
  },
  {
    question: 'Nhân viên có thể xem điểm đánh giá 360 độ của đồng nghiệp khác không?',
    answer: 'Không. Theo quy chế phân quyền bảo mật đánh giá, nhân viên chỉ truy cập và điền Biểu mẫu Tự đánh giá 360° cũng như theo dõi kết quả cá nhân của mình. Chỉ Quản trị HR và Quản lý cấp cao mới có quyền xem bảng tổng hợp toàn đơn vị.',
    category: 'PERFORMANCE',
    audience: 'INTERNAL',
    keywords: ['bảo mật đánh giá', 'xem điểm đồng nghiệp', 'phân quyền', '360'],
  },
  {
    question: 'Hoạt động Happy Friday và gắn kết đội nhóm được tổ chức như thế nào?',
    answer: 'Công ty tổ chức Happy Friday định kỳ vào 16:00 chiều thứ Sáu hàng tuần kèm ngân sách hoạt động gắn kết đội nhóm (Team Building) theo từng quý nhằm tăng sự kết nối giữa các phòng ban.',
    category: 'BENEFITS',
    audience: 'INTERNAL',
    keywords: ['happy friday', 'team building', 'gắn kết', 'văn hóa'],
  },
  {
    question: 'Nhân sự cần tuân thủ những quy định bảo mật thông tin nào khi làm việc tại UpCareer?',
    answer: 'Mọi nhân sự phải bật xác thực 2 lớp (2FA) cho email và công cụ công việc, sử dụng VPN khi truy cập hệ thống nội bộ, luôn khóa màn hình khi rời chỗ ngồi và tuyệt đối không chia sẻ CV ứng viên, bảng lương hay dữ liệu mật nhân sự ra bên ngoài.',
    category: 'POLICY',
    audience: 'INTERNAL',
    keywords: ['bảo mật', 'an toàn thông tin', '2fa', 'vpn', 'dữ liệu mật'],
  },

  // ===================== HR_ONLY FAQs (5) =====================
  {
    question: 'HR vận hành quy trình phê duyệt bán tự động cho các đề xuất của AI như thế nào?',
    answer: 'Khi Trợ Lý UpCareer phát hiện nhân sự có dấu hiệu căng thẳng qua khảo sát hoặc có khoảng trống kỹ năng / chứng chỉ sắp hết hạn, hệ thống tạo Bản đề xuất chờ duyệt kèm trích dẫn chính sách nội bộ. HR kiểm tra tại Cổng Duyệt Đề Xuất trên trang Gắn kết, Hội nhập, Hiệu suất hoặc Đào tạo, có thể chỉnh sửa lại nội dung thư nháp rồi bấm "Duyệt & Gửi Email" để gửi thông báo chính thức.',
    category: 'POLICY',
    audience: 'HR_ONLY',
    keywords: ['bán tự động', 'duyệt', 'approval', 'hr', 'quy trình duyệt'],
  },
  {
    question: 'HR lập và phê duyệt lộ trình hội nhập 30 ngày cho nhân sự mới như thế nào?',
    answer: 'Tại trang Hội nhập, HR chọn nhân sự mới và vị trí trúng tuyển để Trợ Lý UpCareer đối chiếu Cẩm nang Hội nhập & Quy trình Thử việc 60 ngày, tự động đề xuất checklist 30 ngày kèm thư chào mừng & cấp phát tài khoản IT. HR rà soát chỉnh sửa tại Cổng Duyệt Đề Xuất trước khi bấm duyệt giao việc và gửi thông báo.',
    category: 'ONBOARDING',
    audience: 'HR_ONLY',
    keywords: ['lộ trình 30 ngày', 'duyệt onboarding', 'giao việc', 'cấp phát it', 'hr'],
  },
  {
    question: 'HR sử dụng tính năng tổng hợp đánh giá 360 độ và nhắc nộp Magic Link ra sao?',
    answer: 'Tại trang Quản trị Hiệu suất, HR có thể yêu cầu Trợ Lý UpCareer tổng hợp điểm KPI thực tế cùng các nhận xét 360° để phân tích điểm mạnh, điểm cần cải thiện và đề xuất kế hoạch bồi dưỡng IDP/PIP. Mọi email nhắc nộp Magic Link hoặc trao đổi kết quả đều được đưa vào Cổng Duyệt Đề Xuất để HR phê duyệt trước khi gửi.',
    category: 'PERFORMANCE',
    audience: 'HR_ONLY',
    keywords: ['tổng hợp 360', 'nhắc nộp', 'magic link', 'idp', 'pip', 'hr'],
  },
  {
    question: 'Công thức tính và theo dõi hiệu quả đầu tư đào tạo (Training ROI) cho HR là gì?',
    answer: 'Hiệu quả đầu tư đào tạo được tính theo công thức: Training ROI (%) = ((Giá trị lợi ích mang lại - Chi phí đào tạo) / Chi phí đào tạo) x 100%. HR theo dõi số liệu chi phí, giá trị mang lại và chỉ số ROI từng khóa học ngay trên trang Đào tạo để tối ưu ngân sách L&D hàng quý.',
    category: 'TRAINING_MATRIX',
    audience: 'HR_ONLY',
    keywords: ['training roi', 'hiệu quả đào tạo', 'ngân sách', 'chi phí', 'lợi ích'],
  },
  {
    question: 'HR xử lý yêu cầu xóa dữ liệu cá nhân hoặc bảo mật hồ sơ ứng viên trong bao lâu?',
    answer: 'Theo Quy định Bảo mật Hồ sơ & Dữ liệu Nhân sự, khi ứng viên hoặc nhân viên gửi yêu cầu tra cứu, chỉnh sửa hoặc xóa thông tin cá nhân, Bộ phận Nhân sự cần xác minh danh tính và hoàn tất xử lý trong vòng tối đa 05 ngày làm việc, đồng thời lưu vết phê duyệt nội bộ.',
    category: 'POLICY',
    audience: 'HR_ONLY',
    keywords: ['xóa dữ liệu', 'bảo mật hồ sơ', '5 ngày', 'quyền riêng tư', 'hr'],
  },
];
