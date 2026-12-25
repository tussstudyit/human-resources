'use client';

import AttemptReview from '@/components/assessment/AttemptReview';
import EvaluationPanel from './EvaluationPanel';
import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  FileText,
  Sparkles,
  Calendar,
  Video,
  ExternalLink,
  Download,
  RefreshCw,
  Award,
  CheckCircle2,
  Clock,
  User,
  Mail,
  Phone,
  Briefcase,
  Archive,
  DollarSign,
  Code2,
  Zap,
  Trash2,
  XCircle,
} from 'lucide-react';
import { Candidate, InterviewScheduleInfo, TalentPoolInfo } from '@/types/recruitment';
import {
  fetchCandidateCvBlob,
  reEvaluateCandidate,
  scheduleCandidateInterview,
  archiveCandidateTalentPool,
  getEvaluationHistory,
  getJobCandidates,
  deleteCandidate,
  rejectCandidate,
} from '@/lib/api/recruitment';
import { useToastStore } from '@/store/useToastStore';
import { useAuthStore } from '@/store/useAuthStore';

interface CandidateDetailModalProps {
  jobTitle?: string;
  initialSlot?:string;
  candidate: Candidate | null;
  onClose: () => void;
  onCandidateUpdated?: (updated: Candidate) => void;
  onCandidateDeleted?: (id: string) => void;
}

export default function CandidateDetailModal({
  jobTitle,initialSlot,
  candidate,
  onClose,
  onCandidateUpdated,
  onCandidateDeleted,
}: CandidateDetailModalProps) {
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [pdfFailed, setPdfFailed] = useState(false);
  const [savingCv, setSavingCv] = useState(false);
  const [reEvaluating, setReEvaluating] = useState(false);
  const [showSchedule,setShowSchedule]=useState(false);
  const [slot,setSlot]=useState('');
  const [interviewer,setInterviewer]=useState('');
  useEffect(()=>{setSlot(initialSlot||'');setInterviewer('');setShowSchedule(!!initialSlot);setDeliveryPending(false);},[candidate?.id,initialSlot]);
  const [schedulingMeet, setSchedulingMeet] = useState(false);
  const [archivingPool, setArchivingPool] = useState(false);
  const [deliveryPending, setDeliveryPending] = useState(false);
  const [deliveryRevision, setDeliveryRevision] = useState(0);
  const [deleting, setDeleting] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const canDelete = useAuthStore(s => s.user?.role === 'HR' || s.user?.role === 'MANAGER');
  const updatedRef = useRef(onCandidateUpdated);
  const dialogRef = useRef<HTMLDivElement>(null);
  updatedRef.current = onCandidateUpdated;
  const { showToast } = useToastStore();

  useEffect(() => {
    if (!candidate?.id) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.focus();
    const trapFocus = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const items = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),summary,[tabindex="0"]') || [])
        .filter(element => element.getClientRects().length > 0);
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
        event.preventDefault(); last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first?.focus();
      }
    };
    document.addEventListener('keydown', trapFocus);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener('keydown', trapFocus);
      if (previous?.isConnected) previous.focus();
    };
  }, [candidate?.id]);

  useEffect(() => {
    if (!candidate?.id || !deliveryPending) return;
    let active = true;
    let count = 0;
    const candidateId = candidate.id;
    const jobId = candidate.jobId;
    const timer = setInterval(async () => {
      try {
        const [history, candidates] = await Promise.all([getEvaluationHistory(candidateId), getJobCandidates(jobId)]);
        if (!active) return;
        const updated = candidates.find(c => c.id === candidateId);
        if (updated) updatedRef.current?.(updated);
        setDeliveryRevision(value => value + 1);
        const waiting = history[0]?.events.some(e => e.type === 'DELIVERY_REQUESTED' && ['PENDING','PROCESSING'].includes(String(e.data.status)));
        if (!waiting || ++count >= 24) setDeliveryPending(false);
      } catch {
        if (++count >= 24 && active) setDeliveryPending(false);
      }
    }, 2500);
    return () => { active = false; clearInterval(timer); };
  }, [candidate?.id, deliveryPending]);

  // Load PDF Blob when candidate changes
  useEffect(() => {
    if (!candidate) return;

    let active = true;
    let createdUrl: string | null = null;

    setLoadingPdf(true);
    setPdfFailed(false);
    setPdfBlobUrl(null);

    fetchCandidateCvBlob(candidate.id)
      .then((blob) => {
        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setPdfBlobUrl(createdUrl);
      })
      .catch(() => {
        if (active) setPdfFailed(true);
      })
      .finally(() => {
        if (active) setLoadingPdf(false);
      });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [candidate?.id]);

  // Keyboard shortcut: ESC to close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!candidate) return null;

  // Extract parsedSkillsJson data safely
  const parsed = candidate.parsedSkillsJson;
  let skillsList: string[] = [];
  let interviewSchedule: InterviewScheduleInfo | undefined;
  let talentPool: TalentPoolInfo | undefined;

  if (Array.isArray(parsed)) {
    skillsList = parsed;
  } else if (parsed && typeof parsed === 'object') {
    if (Array.isArray(parsed.skills)) {
      skillsList = parsed.skills;
    }
    if (parsed.interviewSchedule) {
      interviewSchedule = parsed.interviewSchedule;
    }
    if (parsed.talentPool) {
      talentPool = parsed.talentPool;
    }
  }

  const salaryBenchmark = (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? (parsed as any).salaryBenchmark : undefined;
  const practicalScore = (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? (parsed as any).practicalProjectScore : undefined;
  const practicalHighlights = (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? (parsed as any).practicalProjectHighlights : undefined;

  const score = candidate.matchScore ?? 0;
  const isPending = candidate.aiStatus === 'PENDING';
  const evaluation = parsed && !Array.isArray(parsed) ? parsed.evaluation : undefined;
  const approved = evaluation?.approvalStatus === 'APPROVED';
  const rejected = parsed && !Array.isArray(parsed) && parsed.rejection?.status === 'REJECTED';

  const application=parsed&&!Array.isArray(parsed)?parsed.application:undefined;
  const closed=!!rejected||!!talentPool?.tier;
  const hasMeeting=!!interviewSchedule && !['COMPLETED','CANCELLED'].includes(interviewSchedule.status||'') && !!(interviewSchedule.googleMeetUrl || interviewSchedule.status==='SCHEDULED');
  const upcoming=hasMeeting && !(Date.parse(interviewSchedule?.time||'')+3600000<=Date.now());
  const blocked=closed || !approved || isPending || deliveryPending || rejecting || deleting || schedulingMeet || archivingPool || reEvaluating;
  const getScoreBadge = (sc: number) => {
    if (sc >= 80) return 'bg-[#f0fdf4] text-[#166534] border-[#bbf7d0]';
    if (sc >= 50) return 'bg-[#fefce8] text-[#854d0e] border-[#fef08a]';
    return 'bg-[#fef2f2] text-[#991b1b] border-[#fecaca]';
  };

  const handleReEvaluate = async () => {
    try {
      setReEvaluating(true);
      const res = await reEvaluateCandidate(candidate.id);
      showToast({
        type: 'success',
        title: 'Đã gửi yêu cầu thẩm định',
        message: res.message || 'AI Agent đang tiến hành chấm lại hồ sơ...',
      });
      if (onCandidateUpdated) {
        onCandidateUpdated({ ...candidate, aiStatus: 'PENDING', matchScore: null, parsedSkillsJson: { ...(parsed && !Array.isArray(parsed) ? parsed : {}), evaluation: { id: '', status: 'PENDING', approvalStatus: 'PENDING_HR' } } });
      }
    } catch {
      showToast({
        type: 'error',
        title: 'Thao tác thất bại',
        message: 'Không thể kích hoạt AI chấm lại.',
      });
    } finally {
      setReEvaluating(false);
    }
  };

  const handleScheduleMeet = async () => {
    if (blocked || hasMeeting) return;
    const date=new Date(slot+':00+07:00');
    if (!(date.getTime()>Date.now())) {
      showToast({type:'error',title:'Vui lòng chọn thời gian trong tương lai'});
      return;
    }
    try {
      setSchedulingMeet(true);
      const res = await scheduleCandidateInterview(candidate.id, 'ONLINE',{start:date.toISOString(),interviewer:interviewer.trim()});
      if (!res.success) throw new Error(res.message);
      setDeliveryPending(true);
      setShowSchedule(false);
      showToast({
        type: 'info',
        title: 'Đã tiếp nhận yêu cầu phỏng vấn',
        message: res.message || 'Đang tạo sự kiện Google Calendar & link Meet...',
      });
      if (res?.updatedCandidate && onCandidateUpdated) {
        onCandidateUpdated(res.updatedCandidate);
      }
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Thao tác thất bại',
        message: err.response?.data?.message || err.message || 'Không thể kết nối đến hệ thống xếp lịch phỏng vấn.',
      });
    } finally {
      setSchedulingMeet(false);
    }
  };

  const handleArchivePool = async () => {
    if(!window.confirm(`Lưu ${candidate.name} vào kho nhân tài và gửi email đến ${candidate.email} thông báo không tiếp tục tuyển cho vị trí hiện tại?`))return;
    try {
      setArchivingPool(true);
      const res = await archiveCandidateTalentPool(candidate.id);
      if (!res.success) throw new Error(res.message);
      setDeliveryPending(true);
      showToast({
        type: 'success',
        title: 'Đã tiếp nhận yêu cầu phản hồi',
        message: res.message || 'Đã phân bổ hồ sơ vào Kho Nhân Tài & gửi email phản hồi.',
      });
      if (res?.updatedCandidate && onCandidateUpdated) {
        onCandidateUpdated(res.updatedCandidate);
      }
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Thao tác thất bại',
        message: err.response?.data?.message || err.message || 'Không thể kết nối đến hệ thống lưu trữ kho nhân tài.',
      });
    } finally {
      setArchivingPool(false);
    }
  };

  const handleReject = async () => {
    if(!window.confirm(`Gửi thư từ chối ứng tuyển đến ${candidate.email} cho hồ sơ ${candidate.name}?\nHệ thống sẽ gửi email phản hồi và chuyển hồ sơ sang Đã từ chối sau khi xác nhận gửi thành công. Hồ sơ không được tự lưu vào Talent Pool.`))return;
    setRejecting(true);
    try{
      const response=await rejectCandidate(candidate.id);
      if(!response.success)throw new Error(response.message);
      setDeliveryPending(true);
      showToast({type:'info',title:'Đã tiếp nhận yêu cầu từ chối',message:'Hệ thống đang xử lý thư phản hồi. Trạng thái gửi sẽ cập nhật trong lịch sử.'});
    }catch(error:any){showToast({type:'error',title:'Chưa gửi được thư từ chối',message:error?.response?.data?.message||error?.message||'Vui lòng kiểm tra lịch sử và thử lại.'});}
    finally{setRejecting(false);}
  };

  // Saved from memory: there is no plain link to the file, only the request
  // that carries the login.
  const handleDownload = async () => {
    setSavingCv(true);
    try {
      const url = URL.createObjectURL(await fetchCandidateCvBlob(candidate.id));
      const a = document.createElement('a');
      a.href = url;
      const safeName = candidate.name.normalize('NFC')
        .replace(/[^\p{L}\p{M}\p{N}_-]+/gu, '_').slice(0, 80);
      a.download = 'CV_' + (safeName || 'ung_vien') + '.pdf';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      showToast({ type: 'error', title: 'Chưa tải được CV', message: 'Vui lòng thử lại.' });
    } finally {
      setSavingCv(false);
    }
  };

  const handleCopyMeetUrl = (url: string) => {
    if (!navigator.clipboard) return;
    navigator.clipboard.writeText(url).then(() => {
      showToast({
        type: 'success',
        title: 'Đã sao chép liên kết',
        message: 'Đã sao chép đường dẫn Google Meet vào bộ nhớ tạm.',
      });
    });
  };

  const handleDelete = async () => {
    if (!window.confirm(`Xóa hồ sơ của ${candidate.name}?\nThông tin ứng viên, CV và lịch sử đánh giá sẽ bị xóa khỏi hệ thống và không thể khôi phục tại đây. Lịch Google Calendar và email đã gửi không được thu hồi.`)) return;
    setDeleting(true);
    try {
      const result = await deleteCandidate(candidate.id);
      onCandidateDeleted?.(candidate.id);
      onClose();
      showToast({type:result.fileCleanupPending?'warning':'success',title:'Đã xóa hồ sơ',message:result.fileCleanupPending?'Hồ sơ đã được xóa. Quản trị viên cần kiểm tra việc dọn tệp CV.':'Đã xóa thông tin ứng viên, CV và lịch sử đánh giá.'});
    } catch (error: any) {
      showToast({type:'error',title:'Không xóa được hồ sơ',message:error?.response?.data?.message||'Vui lòng thử lại hoặc kiểm tra tác vụ đang xử lý.'});
    } finally {setDeleting(false);}
  };

  return (
    <div className="uc-modal fixed inset-0 z-50 flex items-center justify-center p-1 sm:p-4 bg-black/40 backdrop-blur-sm animate-fade-in font-sans">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="candidate-details-title" tabIndex={-1} className="bg-white border border-[#ebebeb] rounded-2xl w-full max-w-7xl h-[96dvh] sm:h-[92dvh] flex flex-col shadow-[0px_4px_16px_rgba(0,0,0,0.08),0px_16px_32px_-4px_rgba(0,0,0,0.12)] overflow-hidden">
        {/* Modal Top Bar */}
        <div className="max-h-[35vh] overflow-auto px-4 sm:px-6 py-3.5 border-b border-slate-200 flex flex-wrap gap-3 items-center justify-between bg-white">
          <div className="flex items-center space-x-3.5">
            <div className="h-9 w-9 rounded-lg bg-linear-to-br from-red-600 to-rose-700 text-white flex items-center justify-center font-bold text-sm uppercase shadow-xs">
              {candidate.name[0] || 'C'}
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 id="candidate-details-title" className="text-lg font-bold text-slate-900 tracking-tight">
                  {candidate.name}
                </h2>
                {isPending ? (
                  <span className="font-mono text-[10px] font-medium px-2 py-0.5 rounded-[4px] bg-[#fefce8] text-[#854d0e] border border-[#fef08a] flex items-center">
                    <Clock className="w-2.5 h-2.5 mr-1 animate-spin" /> ĐANG CHẤM CV
                  </span>
                ) : (
                  <span
                    className={`font-mono text-[10px] font-semibold px-2 py-0.5 rounded-[4px] border ${getScoreBadge(
                      score
                    )}`}
                  >
                    {candidate.matchScore == null ? 'CHƯA CÓ ĐIỂM' : `ĐIỂM: ${candidate.matchScore == null ? 'Chưa có điểm' : `${score}%`}`}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 break-all text-xs text-slate-600 mt-0.5">
                <span className="flex items-center">
                  <Mail className="w-3 h-3 mr-1 text-slate-400" aria-hidden="true" /> {candidate.email}
                </span>
                {candidate.phone && (
                  <span>• {candidate.phone}</span>
                )}
                {candidate.experienceYears !== null &&
                  candidate.experienceYears !== undefined && (
                    <span className="text-slate-900 font-semibold">
                      • {candidate.experienceYears} năm kinh nghiệm
                    </span>
                  )}
              </div>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {canDelete && <button onClick={handleReject} disabled={blocked||upcoming}
              title={approved?'Gửi thư phản hồi từ chối cho ứng viên':'Cần HR duyệt kết quả sau khi xem bằng chứng trước khi gửi thư'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-50 disabled:opacity-50">
              <XCircle className="h-3.5 w-3.5" aria-hidden="true"/>{rejected?'Đã từ chối':rejecting?'Đang gửi yêu cầu…':'Từ chối / Gửi phản hồi'}
            </button>}
            {canDelete && <button onClick={handleDelete} disabled={deleting || rejecting || isPending || deliveryPending || schedulingMeet || archivingPool || reEvaluating}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 text-red-700 text-xs font-medium hover:bg-red-50 disabled:opacity-50"
              title="Xóa thông tin ứng viên, CV và lịch sử đánh giá">
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true"/>{deleting?'Đang xóa…':'Xóa hồ sơ'}
            </button>}
            <button
              onClick={()=>setShowSchedule(!showSchedule)} aria-expanded={showSchedule}
              disabled={blocked||hasMeeting}
              className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors disabled:opacity-50 shadow-xs cursor-pointer focus-ring"
              title="Xếp lịch Google Meet và gửi thư mời cho ứng viên"
            >
              <Video className={`w-3.5 h-3.5 ${schedulingMeet ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>{schedulingMeet ? 'Đang tạo Meet...' : 'Lên lịch Meet'}</span>
            </button>

            <button
              onClick={handleArchivePool}
              disabled={blocked||upcoming}
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-medium transition-colors disabled:opacity-50 shadow-xs cursor-pointer focus-ring"
              title="Lưu kho nhân tài và gửi email phản hồi"
            >
              <Archive className={`w-3.5 h-3.5 ${archivingPool ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>{archivingPool ? 'Đang lưu...' : 'Lưu Talent Pool và gửi thư'}</span>
            </button>

            <button
              onClick={handleReEvaluate}
              disabled={reEvaluating || rejecting || deleting || deliveryPending || isPending}
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-medium transition-colors disabled:opacity-50 shadow-xs cursor-pointer focus-ring"
              title="Gửi lại CV cho Trợ Lý UpCareer phân tích"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${reEvaluating || isPending ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>{isPending ? 'Đang chấm...' : 'Chấm lại AI'}</span>
            </button>

            {candidate.cvUrl && (
              <button
                onClick={() => void handleDownload()}
                disabled={savingCv}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-[6px] bg-white hover:bg-[#fafafa] text-[#171717] border border-[#ebebeb] text-xs font-medium transition-colors shadow-[0px_1px_1px_rgba(0,0,0,0.04)] cursor-pointer focus-ring"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{savingCv ? 'Đang tải…' : 'Tải CV'}</span>
              </button>
            )}

            <button
              onClick={onClose}
              className="p-1.5 rounded-[6px] text-[#8f8f8f] hover:text-[#171717] hover:bg-[#fafafa] transition-colors cursor-pointer focus-ring"
              aria-label="Đóng cửa sổ chi tiết (Esc)"
              title="Đóng (Esc)"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {upcoming && <p className="px-6 py-2 text-xs text-blue-800 bg-blue-50">Đã có lịch phỏng vấn. Phản hồi kết quả sau khi buổi phỏng vấn kết thúc.</p>}
        {showSchedule && !blocked && !hasMeeting && <form className="flex flex-wrap gap-3 items-end border-b bg-slate-50 px-6 py-4 text-sm max-h-[35vh] overflow-auto" onSubmit={e=>{e.preventDefault();void handleScheduleMeet();}}>
          <label className="grid gap-1">Bắt đầu (giờ Việt Nam, 60 phút)
            <input type="datetime-local" required value={slot} onChange={e=>setSlot(e.target.value)} className="rounded border bg-white p-2"/>
          </label>
          <label className="grid gap-1">Email người phỏng vấn
            <input type="email" required value={interviewer} onChange={e=>setInterviewer(e.target.value)} className="rounded border bg-white p-2"/>
          </label>
          <button type="submit" className="rounded-lg bg-red-700 text-white px-4 py-2 font-semibold">Kiểm tra lịch và gửi thư mời</button>
          <button type="button" className="px-3 py-2" onClick={()=>setShowSchedule(false)}>Hủy</button>
          <p className="w-full text-xs text-slate-600">Nếu cả hai lịch đều trống, hệ thống sẽ tạo Meet và gửi thư mời tới {candidate.email}. Người phỏng vấn cần chia sẻ quyền xem lịch bận với tài khoản tuyển dụng.</p>
        </form>}
        {!closed&&!approved&&!isPending&&!hasMeeting&&<p className="bg-amber-50 text-amber-950 px-5 py-2 text-sm">{candidate.matchScore==null?'Hồ sơ chưa có điểm. Hãy kiểm tra lỗi xử lý trước khi chấm lại.':'HR cần duyệt kết quả trong phần đánh giá trước khi lên lịch hoặc gửi thư.'}</p>}
        {/* Modal Split View Body */}
        <div className="flex-1 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
          {/* Left Column: Inline PDF Viewer */}
          <div className="w-full lg:w-1/2 h-48 lg:h-auto shrink-0 border-r border-[#ebebeb] flex flex-col bg-[#fafafa]">
            <div className="px-4 py-2 bg-white border-b border-[#ebebeb] flex items-center justify-between text-xs text-[#8f8f8f] font-mono">
              <span className="flex items-center font-medium text-[#171717]">
                <FileText className="w-3.5 h-3.5 mr-1.5 text-[#0070f3]" />
                BẢN XEM TRƯỚC HỒ SƠ CV
              </span>
              <span className="text-xs truncate max-w-[45%]">{jobTitle}</span>
            </div>

            <div className="flex-1 p-3 relative flex items-center justify-center">
              {loadingPdf && (
                <div className="flex flex-col items-center space-y-2 text-[#8f8f8f] text-xs font-mono">
                  <div className="h-5 w-5 border-2 border-[#171717] border-t-transparent rounded-full animate-spin"></div>
                  <span>Đang mở CV…</span>
                </div>
              )}

              {pdfFailed && !loadingPdf && (
                <p className="p-6 max-w-sm text-center text-sm text-slate-600">
                  Chưa mở được bản xem trước. Bấm “Tải CV” ở phía trên để xem trên máy.
                </p>
              )}

              {pdfBlobUrl && !loadingPdf && (
                <iframe
                  src={`${pdfBlobUrl}#toolbar=0&navpanes=0`}
                  title="Candidate CV Preview"
                  className="w-full h-full rounded-[8px] border border-[#ebebeb] bg-white shadow-[0px_1px_1px_rgba(0,0,0,0.04)]"
                />
              )}
            </div>
          </div>

          {/* Right Column: AI Analysis & Insights */}
          <div className="w-full lg:w-1/2 lg:overflow-y-auto p-4 sm:p-6 space-y-5 bg-white">
            {deliveryPending && <p role="status" className="text-sm text-slate-700">Đang kiểm tra kết quả gửi từ workflow…</p>}
            {application && (application.salaryExpectation||application.coverNote) && <section className="rounded-lg border p-4 text-sm space-y-2 break-words">
              {application.salaryExpectation&&<p><strong>Mức lương mong muốn</strong> · {application.salaryExpectation}</p>}
              {application.coverNote&&<><strong>Thư giới thiệu</strong><p className="whitespace-pre-wrap">{application.coverNote}</p></>}
            </section>}
            {canDelete && <AttemptReview key={'test-' + candidate.id} candidateId={candidate.id} />}
            <EvaluationPanel candidate={candidate} refreshKey={deliveryRevision} onApproved={(id) => {
              if (onCandidateUpdated) onCandidateUpdated({ ...candidate, parsedSkillsJson: {
                ...(parsed && !Array.isArray(parsed) ? parsed : {}), evaluation: {
                  ...(evaluation || {}), id, status: evaluation?.status || 'DONE', approvalStatus: 'APPROVED'
                }
              }});
            }} />
            {/* AI Match Score Summary Card */}
            <div className="border border-[#ebebeb] rounded-[8px] p-4 bg-[#fafafa] space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-mono text-[10px] font-medium text-[#8f8f8f] uppercase tracking-wider">
                    ĐÁNH GIÁ THEO RUBRIC VÀ BẰNG CHỨNG
                  </div>
                  <h3 className="text-xs font-semibold text-[#171717] mt-0.5">
                    Độ Tương Thích Tuyển Dụng
                  </h3>
                </div>

                {isPending ? (
                  <div className="px-3 py-1.5 rounded-[6px] border border-[#fde68a] bg-[#fffbeb] text-[#b45309] font-mono font-medium text-xs flex items-center space-x-1.5">
                    <RefreshCw className="w-3 h-3 animate-spin text-[#d97706]" />
                    <span>AI_EVALUATING</span>
                  </div>
                ) : (
                  <div
                    className={`px-3 py-1.5 rounded-[6px] border font-mono font-bold text-sm ${getScoreBadge(
                      score
                    )}`}
                  >
                    {candidate.matchScore == null ? 'Chưa có điểm' : `${score}%`}
                  </div>
                )}
              </div>

              {isPending && (
                <div className="p-2.5 rounded-[6px] bg-[#fffbeb] border border-[#fde68a] text-[#854d0e] flex items-center space-x-2 text-xs font-sans">
                  <Sparkles className="w-4 h-4 text-[#d97706] shrink-0 animate-spin" />
                  <span>Trợ Lý UpCareer đang thẩm định lại hồ sơ... Kết quả sẽ tự động cập nhật sau vài giây.</span>
                </div>
              )}

              {/* Summary text */}
              <div className="p-3 rounded-[6px] bg-white border border-[#ebebeb] text-[#4d4d4d] text-xs leading-relaxed">
                {candidate.summary && !isPending ? (
                  <p>{candidate.summary}</p>
                ) : isPending ? (
                  <p className="text-[#854d0e] italic font-mono text-[11px] flex items-center space-x-1.5">
                    <span>AI Agent đang trích xuất kỹ năng & tính toán độ tương thích...</span>
                  </p>
                ) : (
                  <p className="text-[#8f8f8f] italic font-mono text-[11px]">
                    Chưa có bản tóm tắt từ AI.
                  </p>
                )}
              </div>
            </div>

            {/* Enterprise Tech ATS Metrics: Salary Benchmark & Practical Project Score */}
            {(salaryBenchmark || practicalScore !== undefined) && (
              <div className="grid grid-cols-2 gap-3">
                {salaryBenchmark && (
                  <div className="border border-[#bbf7d0] bg-[#f0fdf4] rounded-[8px] p-3 space-y-1">
                    <div className="font-mono text-[10px] font-semibold text-[#166534] uppercase tracking-wider flex items-center space-x-1">
                      <DollarSign className="w-3 h-3 text-[#16a34a]" />
                      <span>ĐỊNH GIÁ LƯƠNG AI</span>
                    </div>
                    <div className="text-xs font-bold text-[#15803d]">
                      {salaryBenchmark.formatted || `${salaryBenchmark.minSalary} - ${salaryBenchmark.maxSalary} VND`}
                    </div>
                    <div className="text-[10px] text-[#166534] opacity-90">
                      Cấp bậc: <span className="font-semibold">{salaryBenchmark.level || 'Chuyên viên'}</span>
                    </div>
                  </div>
                )}

                {practicalScore !== undefined && (
                  <div className="border border-[#bfdbfe] bg-[#eff6ff] rounded-[8px] p-3 space-y-1">
                    <div className="font-mono text-[10px] font-semibold text-[#1e40af] uppercase tracking-wider flex items-center space-x-1">
                      <Zap className="w-3 h-3 text-[#2563eb]" />
                      <span>THỰC CHIẾN DỰ ÁN</span>
                    </div>
                    <div className="text-xs font-bold text-[#1d4ed8]">
                      {practicalScore}/100 Điểm
                    </div>
                    <div className="text-[10px] text-[#1e40af] opacity-90">
                      Tư duy kiến trúc & Production
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Practical Project Highlights */}
            {practicalHighlights && practicalHighlights.length > 0 && (
              <div className="border border-[#ebebeb] bg-[#fafafa] rounded-[8px] p-3.5 space-y-2">
                <div className="font-mono text-[10px] font-semibold text-[#171717] uppercase tracking-wider flex items-center space-x-1.5">
                  <Code2 className="w-3.5 h-3.5 text-[#0070f3]" />
                  <span>ĐIỂM SÁNG THỰC CHIẾN KỸ THUẬT</span>
                </div>
                <ul className="space-y-1.5 text-xs text-[#334155] list-disc list-inside">
                  {practicalHighlights.map((h: string, i: number) => (
                    <li key={i} className="leading-relaxed text-[11px]">{h}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Google Meet & Interview Schedule Card */}
            {interviewSchedule && (
              <div className="border border-[#0070f3]/30 bg-[#d3e5ff]/20 rounded-[8px] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="font-mono text-[10px] font-semibold text-[#0070f3] uppercase tracking-wider flex items-center space-x-1.5">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>LỊCH PHỎNG VẤN ĐÃ TẠO</span>
                  </div>
                  <span className={`font-mono text-[10px] font-medium px-2 py-0.5 rounded-[4px] text-white ${interviewSchedule.rsvpStatus === 'CONFIRMED' ? 'bg-[#16a34a]' : 'bg-[#0070f3]'}`}>
                    {interviewSchedule.rsvpStatus === 'CONFIRMED' ? 'ĐÃ XÁC NHẬN' : interviewSchedule.rsvpStatus==='RESCHEDULE_REQUESTED'?'XIN ĐỔI GIỜ':'CHỜ XÁC NHẬN'}
                  </span>
                </div>

                <div className="space-y-2 text-xs text-[#171717]">
                  {interviewSchedule.time && (
                    <div className="flex items-center space-x-2 font-medium">
                      <Clock className="w-3.5 h-3.5 text-[#0070f3] shrink-0" />
                      <span>{new Date(interviewSchedule.time).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})} (UTC+7)</span>
                    </div>
                  )}

                  {interviewSchedule.interviewer && (
                    <div className="p-2.5 bg-white rounded-[6px] border border-[#ebebeb] text-[11px] space-y-0.5">
                      <div className="font-mono text-[10px] text-[#8f8f8f] uppercase">Người phỏng vấn:</div>
                      <div className="font-semibold text-[#171717]">
                        {interviewSchedule.interviewer.name}{' '}
                        <span className="text-[#0070f3]">({interviewSchedule.interviewer.role})</span>
                      </div>
                      <div className="font-mono text-[10px] text-[#8f8f8f]">
                        {interviewSchedule.interviewer.email}
                      </div>
                    </div>
                  )}

                  {/* Mini Code Challenge */}
                  {interviewSchedule.miniCodeChallenge && (
                    <div className="p-2.5 bg-white rounded-[6px] border border-[#cbd5e1] text-[11px] space-y-1">
                      <div className="font-mono text-[10px] font-semibold text-[#0f172a] uppercase">💡 ĐỀ BÀI THẢO LUẬN KỸ THUẬT:</div>
                      <div className="font-semibold text-[#2563eb]">{interviewSchedule.miniCodeChallenge.title}</div>
                      <div className="text-[#475569]">{interviewSchedule.miniCodeChallenge.taskDescription}</div>
                    </div>
                  )}

                  {/* Google Meet CTA Button */}
                  {interviewSchedule.googleMeetUrl && (
                    <div className="pt-1 flex flex-wrap gap-2">
                      <a
                        href={interviewSchedule.googleMeetUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-[6px] bg-[#0070f3] hover:bg-[#0761d1] text-white font-medium text-xs transition-colors shadow-[0px_1px_1px_rgba(0,0,0,0.04)] focus-ring cursor-pointer"
                      >
                        <Video className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Vào Google Meet</span>
                        <ExternalLink className="w-3 h-3 opacity-80" aria-hidden="true" />
                      </a>

                      <button
                        onClick={() => handleCopyMeetUrl(interviewSchedule!.googleMeetUrl!)}
                        className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-[6px] bg-white hover:bg-[#fafafa] text-[#171717] font-medium text-xs border border-[#ebebeb] transition-colors shadow-[0px_1px_1px_rgba(0,0,0,0.04)] focus-ring cursor-pointer"
                        title="Sao chép link Google Meet"
                      >
                        <span>Sao chép link</span>
                      </button>

                      {interviewSchedule.googleCalendarHtmlLink && (
                        <a
                          href={interviewSchedule.googleCalendarHtmlLink}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-[6px] bg-white hover:bg-[#fafafa] text-[#171717] font-medium text-xs border border-[#ebebeb] transition-colors shadow-[0px_1px_1px_rgba(0,0,0,0.04)] focus-ring cursor-pointer"
                        >
                          <Calendar className="w-3.5 h-3.5 text-[#8f8f8f]" aria-hidden="true" />
                          <span>Google Calendar</span>
                          <ExternalLink className="w-3 h-3 text-[#8f8f8f]" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Talent Pool Card */}
            {talentPool && (
              <div className="border border-[#ebebeb] bg-[#fafafa] rounded-[8px] p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="font-mono text-[10px] font-medium text-[#8f8f8f] uppercase tracking-wider flex items-center space-x-1.5">
                    <Archive className="w-3.5 h-3.5 text-[#171717]" />
                    <span>KHO LƯU TRỮ NHÂN TÀI</span>
                  </div>
                  <span className="font-mono text-[10px] font-medium px-2 py-0.5 rounded-[4px] bg-white border border-[#ebebeb] text-[#171717]">
                    {talentPool.detailedTalentTag || talentPool.tag || talentPool.tier || 'ACTIVE'}
                  </span>
                </div>

                <div className="space-y-1.5 text-xs text-[#4d4d4d]">
                  <div className="flex items-center justify-between">
                    <span className="text-[#8f8f8f]">Kịch bản:</span>
                    <span className="font-medium text-[#171717]">
                      {talentPool.scenario === 'TOP_TALENT'
                        ? 'Ứng viên tiềm năng (Top Talent)'
                        : talentPool.scenario === 'POST_INTERVIEW'
                        ? 'Lưu trữ sau phỏng vấn'
                        : 'Lưu trữ vòng hồ sơ'}
                    </span>
                  </div>
                  {talentPool.reEngagementDate && (
                    <div className="flex items-center justify-between font-mono text-[11px] text-[#2563eb] font-semibold">
                      <span>Chu kỳ tái liên hệ (6 tháng):</span>
                      <span>{new Date(talentPool.reEngagementDate).toLocaleDateString('vi-VN')}</span>
                    </div>
                  )}
                  {talentPool.archivedAt && (
                    <div className="flex items-center justify-between font-mono text-[11px]">
                      <span className="text-[#8f8f8f]">Ngày lưu trữ:</span>
                      <span>{new Date(talentPool.archivedAt).toLocaleDateString('vi-VN')}</span>
                    </div>
                  )}
                  {talentPool.emailSent && (
                    <div className="flex items-center space-x-1 text-[#166534] pt-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Đã gửi email thông báo từ chối tinh tế & khảo sát CX đến ứng viên</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Extracted Skills Section */}
            <div className="border border-[#ebebeb] rounded-[8px] p-4 space-y-2.5">
              <div className="font-mono text-[10px] font-medium text-[#8f8f8f] uppercase tracking-wider flex items-center justify-between">
                <span>KỸ NĂNG BÓC TÁCH ({skillsList.length})</span>
              </div>

              {skillsList.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {skillsList.map((skill, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center px-2 py-1 rounded-[4px] font-mono text-[11px] bg-[#f2f2f2] text-[#171717] border border-[#ebebeb]"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#8f8f8f] italic font-mono text-[11px]">
                  Không tìm thấy dữ liệu kỹ năng bóc tách.
                </p>
              )}
            </div>

            {/* Candidate Metadata Footer */}
            <div className="font-mono text-[10px] text-[#8f8f8f] space-y-0.5 pt-2 border-t border-[#ebebeb]">
              <div>ID: {candidate.id}</div>
              <div>
                CREATED_AT: {new Date(candidate.createdAt).toLocaleString('vi-VN')}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
