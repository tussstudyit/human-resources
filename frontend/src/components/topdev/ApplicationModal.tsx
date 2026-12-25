'use client';

import { CvPreview } from './CvPreview';
import { CvCameraScanner, CvCameraScanResult } from './CvCameraScanner';
import React, { useState, useEffect } from 'react';
import { Job } from '@/types/topdev';
import { applyJob } from '@/lib/api/recruitment';
import {
  Upload,
  FileText,
  CheckCircle2,
  AlertCircle,
  Send,
  Loader2,
  Camera,
} from 'lucide-react';

interface ApplicationModalProps {
  job: Job;
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (candidateName: string, jobTitle: string, appId: string) => void;
}

export const ApplicationModal: React.FC<ApplicationModalProps> = (props) =>
  props.isOpen ? <ApplicationForm key={props.job.id} {...props} /> : null;

const ApplicationForm: React.FC<ApplicationModalProps> = ({
  job,
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [salaryExpectation, setSalaryExpectation] = useState('');
  const [coverNote, setCoverNote] = useState('');

  const [file, setFile] = useState<File | null>(null);
  const [cvSourceTab, setCvSourceTab] = useState<'upload' | 'camera'>('upload');
  const [cameraScanNotice, setCameraScanNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDone, setIsDone] = useState(false);
  const [copyStatus, setCopyStatus] = useState('');
  const [tracking, setTracking] = useState('');
  const [fileRevision, setFileRevision] = useState(0);
  const [appId, setAppId] = useState('');

  useEffect(() => {
    if (isOpen && (isDone || errorMsg)) {
      const region = document.getElementById('job-application');
      region?.focus({ preventScroll: true });
      region?.scrollIntoView?.({ block: 'start' });
    }
  }, [isOpen, isDone, errorMsg]);

  if (!isOpen) return null;

  const selectFile = (selected?: File) => {
    if (!selected || isSubmitting) return;
    setErrorMsg(null);
    setFile(null);
    if (!selected.size) {
      setErrorMsg('Tệp trống. Hãy chọn lại CV.');
      return;
    }

    if (!selected.name.toLowerCase().endsWith('.pdf')) {
      setErrorMsg('Vui lòng chọn file CV định dạng PDF.');
      return;
    }

    if (selected.size > 10 * 1024 * 1024) {
      setErrorMsg('Dung lượng file CV vượt quá giới hạn 10MB.');
      return;
    }

    setFileRevision((v) => v + 1);
    setFile(selected);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!file) {
      setErrorMsg(
        'Vui lòng đính kèm file CV định dạng PDF trước khi nộp hồ sơ.',
      );
      return;
    }

    if (isSubmitting) return;
    setIsSubmitting(true);

    try {
      if (
        file.arrayBuffer &&
        new TextDecoder().decode(await file.slice(0, 5).arrayBuffer()) !==
          '%PDF-'
      )
        throw new Error('Nội dung tệp không phải PDF. Vui lòng chọn lại.');
      const targetJobId = job.backendJobId || job.id;
      const res = await applyJob({
        jobId: targetJobId,
        name: fullName,
        email,
        phone,
        salaryExpectation,
        coverNote,
        file_cv: file,
      });

      if (!res.id)
        throw new Error(
          'Chưa nhận được mã hồ sơ. Hãy liên hệ nhà tuyển dụng để kiểm tra trước khi nộp lại.',
        );
      const generatedAppId = 'APP-' + res.id.slice(0, 8).toUpperCase();
      setTracking(
        res.trackingToken
          ? '/theo-doi-ho-so#' + res.id + '/' + res.trackingToken
          : '',
      );
      setAppId(generatedAppId);
      setIsDone(true);
      if (onSuccess) {
        onSuccess(fullName, job.title, generatedAppId);
      }
    } catch (err) {
      const status =
        typeof err === 'object' && err && 'status' in err ? err.status : null;
      const messages: Record<number, string> = {
        409: 'Bạn đã nộp hồ sơ ứng tuyển vào vị trí này rồi. Hệ thống đã lưu trữ thông tin của bạn.',
        429: 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút.',
        413: 'Dung lượng file CV vượt quá giới hạn 10MB.',
      };
      const detail =
        typeof err === 'object' &&
        err &&
        'message' in err &&
        typeof err.message === 'string'
          ? err.message
          : '';
      setErrorMsg(
        (typeof status === 'number' && messages[status]) ||
          ((status === 400 || err instanceof Error) && detail) ||
          'Có lỗi xảy ra khi nộp hồ sơ. Vui lòng kiểm tra lại kết nối mạng hoặc thử lại.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReset = () => {
    setTracking('');
    setCopyStatus('');
    setIsDone(false);
    setErrorMsg(null);
    setFullName('');
    setEmail('');
    setPhone('');
    setSalaryExpectation('');
    setCoverNote('');
    setFile(null);
    setCvSourceTab('upload');
    setCameraScanNotice(null);
    setAppId('');
    onClose();
  };

  const handleCameraScanComplete = (result: CvCameraScanResult) => {
    setErrorMsg(null);
    setFileRevision((v) => v + 1);
    setFile(result.file);
    if (!fullName.trim() && result.extractedFields.name) {
      setFullName(result.extractedFields.name);
    }
    if (!email.trim() && result.extractedFields.email) {
      setEmail(result.extractedFields.email);
    }
    if (!phone.trim() && result.extractedFields.phone) {
      setPhone(result.extractedFields.phone);
    }
    setCameraScanNotice(
      `Đã tạo ${result.file.name} (${result.pageCount} trang) từ Camera. Vui lòng rà lại thông tin liên hệ bên dưới trước khi gửi.`,
    );
  };

  return (
    <section
      id="job-application"
      tabIndex={-1}
      aria-label="Biểu mẫu ứng tuyển"
      className="scroll-mt-24 rounded-2xl focus:outline-none focus:ring-2 focus:ring-blue-500"
    >
      <div className="relative w-full bg-white rounded-2xl shadow-sm overflow-hidden border border-slate-200">
        <header className="flex items-start gap-3 border-b border-slate-200 p-4 sm:p-6">
          <FileText
            className="shrink-0 rounded-xl bg-rose-50 p-2.5 text-rose-700"
            size={44}
          />
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              Ứng tuyển vị trí này
            </h2>
            {!isDone && (
              <p className="mt-1 text-sm text-slate-600">
                <strong>{job.title}</strong> · {job.company.name}
              </p>
            )}
          </div>
        </header>
        {isDone ? (
          /* Confirmation Success Screen matching tranghienthitimkiem */
          <div className="p-4 sm:p-8 text-center space-y-4 break-words">
            <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-10 h-10" />
            </div>

            <h4 className="text-xl font-bold text-slate-900">
              Nộp Hồ Sơ Ứng Tuyển Thành Công!
            </h4>

            <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
              Bộ phận tuyển dụng của{' '}
              <strong className="text-slate-900">{job.company.name}</strong> đã
              nhận được hồ sơ của bạn.
            </p>

            {/* Application Summary Box */}
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs text-left space-y-2 max-w-md mx-auto">
              <div className="flex justify-between items-center pb-1.5 border-b border-slate-200/80">
                <span className="text-slate-500">Mã hồ sơ:</span>
                <span className="font-mono font-bold text-[#3B66F5] bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                  {appId}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Vị trí:</span>
                <span className="font-semibold text-slate-800 truncate max-w-[70%]">
                  {job.title}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Ứng viên:</span>
                <span className="font-semibold text-slate-800">{fullName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">File CV đính kèm:</span>
                <span className="min-w-0 max-w-[60%] break-all font-semibold text-emerald-700">
                  {file?.name || 'cv_ung_tuyen.pdf'}
                </span>
              </div>
              <div className="flex justify-between items-center pt-1 border-t border-slate-200/80">
                <span className="text-slate-500">Trạng thái:</span>
                <span className="font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                  Đã tiếp nhận
                </span>
              </div>
            </div>

            {tracking && (
              <div className="mx-auto max-w-md space-y-2 rounded-xl bg-blue-50 p-4 text-sm">
                <a
                  className="font-semibold text-blue-800 underline"
                  href={tracking}
                  target="_blank"
                  rel="noreferrer"
                >
                  Theo dõi hồ sơ và lịch phỏng vấn
                </a>
                <button
                  type="button"
                  className="mx-auto block rounded-lg border border-blue-300 bg-white px-3 py-2 font-medium text-blue-800"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(
                        new URL(tracking, window.location.origin).href,
                      );
                      setCopyStatus('Đã sao chép liên kết.');
                    } catch {
                      setCopyStatus(
                        'Hãy mở liên kết và sao chép địa chỉ từ trình duyệt.',
                      );
                    }
                  }}
                >
                  Sao chép liên kết
                </button>
                <span role="status">{copyStatus}</span>
                <p className="text-xs text-slate-700">
                  Hãy lưu liên kết riêng này trước khi rời trang. Liên kết có
                  hiệu lực 60 ngày. Không chia sẻ với người khác.
                </p>
              </div>
            )}
            <div className="pt-2">
              <button
                onClick={handleReset}
                className="px-6 py-2.5 bg-rose-700 hover:bg-rose-800 text-white font-bold text-sm rounded-lg transition-colors cursor-pointer shadow-md"
              >
                Hoàn tất & Quay lại xem việc làm
              </button>
            </div>
          </div>
        ) : (
          /* Application Form matching tranghienthitimkiem */
          <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4">
            <fieldset disabled={isSubmitting} className="min-w-0 space-y-4">
              {errorMsg && (
                <div
                  role="alert"
                  className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs font-semibold text-rose-700 flex items-center gap-2 animate-in fade-in"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-slate-900">
                  1. Chọn CV
                </h4>
                <div
                  role="tablist"
                  aria-label="Phương thức đính kèm CV"
                  className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs font-semibold"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={cvSourceTab === 'upload'}
                    onClick={() => setCvSourceTab('upload')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 transition cursor-pointer ${
                      cvSourceTab === 'upload'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Tải lên file PDF</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={cvSourceTab === 'camera'}
                    onClick={() => setCvSourceTab('camera')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 transition cursor-pointer ${
                      cvSourceTab === 'camera'
                        ? 'bg-white text-indigo-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Camera className="h-3.5 w-3.5" />
                    <span>Quét CV giấy bằng Camera</span>
                  </button>
                </div>
              </div>

              {cvSourceTab === 'camera' ? (
                <CvCameraScanner
                  disabled={isSubmitting}
                  onScanComplete={handleCameraScanComplete}
                />
              ) : (
                /* CV Upload Box with PDF Requirement */
                <div>
                  <label className="flex flex-wrap items-center justify-between gap-1 text-sm font-semibold text-slate-700 mb-1.5">
                    <span>
                      Đính kèm hồ sơ CV <span className="text-red-500">*</span>
                    </span>
                    <span className="text-xs text-slate-500 font-normal">
                      Định dạng PDF (tối đa 10MB)
                    </span>
                  </label>

                  <div
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      selectFile(e.dataTransfer.files[0]);
                    }}
                    className="relative focus-within:ring-2 focus-within:ring-blue-500 border-2 border-dashed border-indigo-200 hover:border-[#3B66F5] rounded-xl p-4 text-center transition-colors bg-indigo-50/40 hover:bg-indigo-50"
                  >
                    <input
                      type="file"
                      accept=".pdf,application/pdf"
                      aria-label="Tải lên tệp CV PDF"
                      onChange={(e) => {
                        selectFile(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                    <div className="flex flex-col items-center justify-center gap-1.5 pointer-events-none">
                      {file ? (
                        <>
                          <FileText className="w-7 h-7 text-emerald-600" />
                          <div className="text-xs font-bold text-slate-900 break-all max-w-full">
                            {file.name}
                          </div>
                          <div className="text-[11px] text-emerald-600 font-semibold">
                            {(file.size / 1024 / 1024).toFixed(2)} MB · Chọn lại
                            để thay tệp
                          </div>
                        </>
                      ) : (
                        <>
                          <Upload className="w-7 h-7 text-slate-400" />
                          <div className="text-xs font-bold text-slate-800">
                            Kéo thả file CV của bạn vào đây hoặc{' '}
                            <span className="text-[#3B66F5]">
                              chọn từ máy tính
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Bản xem trước được xử lý trên thiết bị của bạn
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {cameraScanNotice && file && (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>{cameraScanNotice}</span>
                </div>
              )}

              {file && (
                <CvPreview
                  skills={job.skills}
                  key={fileRevision}
                  file={file}
                  clear={() => setFile(null)}
                  fill={(fields) => {
                    if (!fullName.trim() && fields.name)
                      setFullName(fields.name);
                    if (!phone.trim() && fields.phone) setPhone(fields.phone);
                    if (!email.trim() && fields.email) setEmail(fields.email);
                  }}
                />
              )}
              <h4 className="text-sm font-semibold text-slate-900">
                2. Kiểm tra thông tin liên hệ
              </h4>
              {/* Inputs Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="application-name"
                    className="block text-sm font-semibold text-slate-700 mb-1"
                  >
                    Họ và tên <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="application-name"
                    autoComplete="name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="VD: Nguyễn Văn A"
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#3B66F5]/20 focus:border-[#3B66F5] outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="application-phone"
                    className="block text-sm font-semibold text-slate-700 mb-1"
                  >
                    Số điện thoại <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="application-phone"
                    autoComplete="tel"
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="VD: 0912345678"
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#3B66F5]/20 focus:border-[#3B66F5] outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="application-email"
                    className="block text-sm font-semibold text-slate-700 mb-1"
                  >
                    Email liên hệ <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="application-email"
                    autoComplete="email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="VD: email@example.com"
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#3B66F5]/20 focus:border-[#3B66F5] outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="application-salary"
                    className="block text-sm font-semibold text-slate-700 mb-1"
                  >
                    Mức lương mong muốn
                  </label>
                  <input
                    id="application-salary"
                    type="text"
                    maxLength={120}
                    value={salaryExpectation}
                    onChange={(e) => setSalaryExpectation(e.target.value)}
                    placeholder="VD: 25 triệu/tháng"
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#3B66F5]/20 focus:border-[#3B66F5] outline-none"
                  />
                </div>
              </div>

              {/* Cover Note */}
              <div>
                <label
                  htmlFor="application-cover"
                  className="block text-sm font-semibold text-slate-700 mb-1"
                >
                  Thư giới thiệu / Lời nhắn tới nhà tuyển dụng (Cover Letter)
                </label>
                <textarea
                  id="application-cover"
                  rows={3}
                  maxLength={4000}
                  value={coverNote}
                  onChange={(e) => setCoverNote(e.target.value)}
                  placeholder="Tóm tắt ngắn gọn lý do bạn phù hợp với vị trí này..."
                  className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#3B66F5]/20 focus:border-[#3B66F5] outline-none resize-none"
                />
              </div>

              <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
                <h4 className="mb-1 font-semibold">3. Xác nhận và gửi</h4>
                Sau khi gửi, Trợ Lý UpCareer sẽ đối chiếu nội dung CV với
                yêu cầu công việc. Bộ phận tuyển dụng xem xét kết quả và quyết
                định bước tiếp theo.
              </div>
              <div className="pt-2 flex flex-wrap items-center justify-end gap-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                >
                  Xem lại mô tả công việc
                </button>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-6 py-2.5 bg-rose-700 hover:bg-rose-800 active:bg-blue-800 disabled:bg-slate-300 text-white font-bold text-sm rounded-lg transition-all shadow-md flex items-center gap-2 cursor-pointer disabled:cursor-not-allowed"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Đang nộp hồ sơ...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      <span>Gửi hồ sơ ứng tuyển</span>
                    </>
                  )}
                </button>
              </div>
            </fieldset>
          </form>
        )}
      </div>
    </section>
  );
};
