'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Edit3,
  BookOpen,
  Send,
  RefreshCw,
  Clock,
  Sparkles,
  Mail,
} from 'lucide-react';
import { aiApi, AiProposalItem } from '@/lib/api/ai';

interface SemiAutoApprovalPanelProps {
  moduleFilter?: 'ENGAGEMENT' | 'TRAINING' | 'ALL';
  title?: string;
  subtitle?: string;
  refreshTrigger?: number;
  onApprovedSuccess?: (msg: string) => void;
}

export const SemiAutoApprovalPanel: React.FC<SemiAutoApprovalPanelProps> = ({
  moduleFilter = 'ALL',
  title = 'Cổng Duyệt Bán Tự Động AI (Human-in-the-Loop)',
  subtitle = 'Local LLM + LangChain RAG phân tích dữ liệu, trích dẫn Kho tri thức và soạn sẵn bản nháp — chỉ kích hoạt n8n gửi Email khi HR phê duyệt.',
  refreshTrigger = 0,
  onApprovedSuccess,
}) => {
  const [proposals, setProposals] = useState<AiProposalItem[]>([]);
  const [tab, setTab] = useState<'PENDING_APPROVAL' | 'HISTORY'>('PENDING_APPROVAL');
  const [loading, setLoading] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editSubject, setEditSubject] = useState('');
  const [editBody, setEditBody] = useState('');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadProposals = useCallback(async () => {
    setLoading(true);
    try {
      const list = await aiApi.getProposals(moduleFilter, 'ALL');
      setProposals(list);
    } catch {
      // Ignore silent load error when non-HR
    } finally {
      setLoading(false);
    }
  }, [moduleFilter]);

  useEffect(() => {
    loadProposals();
  }, [loadProposals, refreshTrigger]);

  const pendingList = proposals.filter((p) => p.status === 'PENDING_APPROVAL');
  const historyList = proposals.filter((p) => p.status !== 'PENDING_APPROVAL');
  const visibleList = tab === 'PENDING_APPROVAL' ? pendingList : historyList;

  const startEdit = (item: AiProposalItem) => {
    if (editingId === item.id) {
      setEditingId(null);
      return;
    }
    setEditingId(item.id);
    setEditSubject(item.draftSubject || '');
    setEditBody(item.draftBody || '');
  };

  const handleApprove = async (item: AiProposalItem) => {
    setProcessingId(item.id);
    setBanner(null);
    try {
      const overrides =
        editingId === item.id
          ? { draftSubject: editSubject, draftBody: editBody }
          : undefined;
      const res = await aiApi.approveProposal(item.id, overrides);
      setBanner({
        type: res.status === 'success' ? 'success' : 'error',
        text: res.message || 'Đã phê duyệt & thực thi qua n8n thành công!',
      });
      setEditingId(null);
      await loadProposals();
      if (res.status === 'success' && onApprovedSuccess) {
        onApprovedSuccess(res.message);
      }
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.response?.data?.message || 'Lỗi khi phê duyệt đề xuất bán tự động.',
      });
    } finally {
      setProcessingId(null);
    }
  };

  const handleReject = async (item: AiProposalItem) => {
    setProcessingId(item.id);
    setBanner(null);
    try {
      const res = await aiApi.rejectProposal(
        item.id,
        'HR xem xét chưa cần gửi thông báo thời điểm này',
      );
      setBanner({
        type: 'success',
        text: res.message || 'Đã từ chối đề xuất bán tự động.',
      });
      setEditingId(null);
      await loadProposals();
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.response?.data?.message || 'Không thể từ chối đề xuất.',
      });
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <section className="bg-white rounded-2xl border border-indigo-200/80 shadow-xs p-5 md:p-6 space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-600 shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-bold text-slate-900">{title}</h2>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                BÁN TỰ ĐỘNG · CHỜ DUYỆT ({pendingList.length})
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{subtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex flex-wrap rounded-lg bg-slate-100 p-1 text-xs font-semibold gap-1">
            <button
              type="button"
              onClick={() => setTab('PENDING_APPROVAL')}
              className={`px-3 py-1.5 rounded-md transition cursor-pointer whitespace-nowrap ${
                tab === 'PENDING_APPROVAL'
                  ? 'bg-white text-indigo-700 shadow-xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Chờ HR Duyệt ({pendingList.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('HISTORY')}
              className={`px-3 py-1.5 rounded-md transition cursor-pointer whitespace-nowrap ${
                tab === 'HISTORY'
                  ? 'bg-white text-indigo-700 shadow-xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Lịch Sử Đã Xử Lý ({historyList.length})
            </button>
          </div>
          <button
            type="button"
            onClick={loadProposals}
            disabled={loading}
            className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
            title="Làm mới danh sách đề xuất"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`p-3.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 border ${
            banner.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-rose-50 text-rose-800 border-rose-200'
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-slate-400 hover:text-slate-700 px-1.5 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {visibleList.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-500 bg-slate-50/70 rounded-xl border border-dashed border-slate-200">
          {tab === 'PENDING_APPROVAL'
            ? 'Hiện không có đề xuất AI nào đang chờ duyệt. Khi nhân viên gửi khảo sát cần hỗ trợ hoặc HR yêu cầu AI soạn lộ trình, đề xuất sẽ xuất hiện tại đây.'
            : 'Chưa có lịch sử phê duyệt bán tự động nào.'}
        </div>
      ) : (
        <div className="space-y-3">
          {visibleList.map((item) => {
            const isEditing = editingId === item.id;
            const isBusy = processingId === item.id;

            return (
              <div
                key={item.id}
                className="p-4 rounded-xl border border-slate-200 bg-slate-50/40 hover:bg-white transition-all space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-indigo-100 text-indigo-800">
                        {item.module} · {item.actionType}
                      </span>
                      {Array.isArray(item.kbCitations) &&
                        item.kbCitations.map((c, idx) => (
                          <span
                            key={idx}
                            className="inline-flex items-center gap-1 text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200"
                          >
                            <BookOpen className="w-3 h-3" />
                            Nguồn: {c.sourceCode}
                          </span>
                        ))}
                      <span className="text-[11px] text-slate-400 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {new Date(item.createdAt).toLocaleString('vi-VN')}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900">{item.title}</h3>
                    <p className="text-xs text-slate-600 flex items-start gap-1.5 break-words">
                      <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                      <span className="min-w-0">
                        Người nhận: <strong>{item.targetName}</strong> ({item.targetEmail}) · Webhook:{' '}
                        <code className="text-[11px] bg-slate-100 px-1.5 py-0.5 rounded break-all">
                          {item.webhookPath}
                        </code>
                      </span>
                    </p>
                  </div>

                  {item.status !== 'PENDING_APPROVAL' && (
                    <span
                      className={`text-[11px] font-bold px-2.5 py-1 rounded-full shrink-0 ${
                        item.status === 'APPROVED_EXECUTED'
                          ? 'bg-emerald-100 text-emerald-800'
                          : item.status === 'REJECTED'
                            ? 'bg-slate-200 text-slate-700'
                            : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {item.status === 'APPROVED_EXECUTED'
                        ? `✓ Đã duyệt & gửi (${item.reviewedBy})`
                        : item.status === 'REJECTED'
                          ? `✕ Đã từ chối (${item.reviewedBy})`
                          : '⚠ Lỗi kết nối n8n'}
                    </span>
                  )}
                </div>

                <div className="p-3 rounded-lg bg-indigo-50/60 border border-indigo-100 text-xs text-slate-700 leading-relaxed flex items-start gap-2">
                  <Sparkles className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-indigo-900">Phân tích Local LLM + RAG: </span>
                    {item.aiSummary}
                  </div>
                </div>

                {isEditing ? (
                  <div className="space-y-2.5 bg-white p-3.5 rounded-lg border border-indigo-200">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                        Tiêu đề Email gửi đi (HR có thể chỉnh sửa trước khi duyệt)
                      </label>
                      <input
                        type="text"
                        value={editSubject}
                        onChange={(e) => setEditSubject(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                        Nội dung bản nháp thông điệp
                      </label>
                      <textarea
                        rows={3}
                        value={editBody}
                        onChange={(e) => setEditBody(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      />
                    </div>
                  </div>
                ) : (
                  item.draftBody && (
                    <div className="text-xs text-slate-600 bg-white p-3 rounded-lg border border-slate-200/80">
                      <div className="font-semibold text-slate-800 mb-1">
                        📩 Bản nháp tiêu đề: {item.draftSubject}
                      </div>
                      <p className="text-slate-600 leading-relaxed">{item.draftBody}</p>
                    </div>
                  )
                )}

                {item.status === 'PENDING_APPROVAL' && (
                  <div className="flex items-center justify-end gap-2 pt-1 flex-wrap">
                    <button
                      type="button"
                      onClick={() => startEdit(item)}
                      disabled={isBusy}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>{isEditing ? 'Thu gọn chỉnh sửa' : 'Chỉnh sửa bản nháp'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReject(item)}
                      disabled={isBusy}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Từ chối</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApprove(item)}
                      disabled={isBusy}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs cursor-pointer disabled:opacity-50"
                    >
                      {isBusy ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      <Send className="w-3 h-3" />
                      <span>{isBusy ? 'Đang kích hoạt n8n...' : 'Duyệt & Gửi Email (n8n)'}</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
