'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Bot,
  X,
  Send,
  BookOpen,
  Sparkles,
  ExternalLink,
  Cpu,
} from 'lucide-react';
import { useAuthStore } from '@/store/useAuthStore';
import { aiApi, AiCitation } from '@/lib/api/ai';

interface ChatMsg {
  role: 'user' | 'assistant';
  content: string;
  citations?: AiCitation[];
  latencyMs?: number;
}

const INITIAL_CHAT_MESSAGE: ChatMsg = {
  role: 'assistant',
  content:
    'Xin chào! Tôi là Trợ Lý UpCareer. Bạn cần hỗ trợ tra cứu chính sách, quy trình hay câu hỏi thường gặp nào?',
};

export const FloatingRagChatbot: React.FC = () => {
  const pathname = usePathname();
  const { user, isAuthenticated } = useAuthStore();
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>([INITIAL_CHAT_MESSAGE]);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Reset conversation whenever account/role changes (e.g., HR -> EMPLOYEE or logout)
  // so no previous HR_ONLY answers or citations leak into another user's session.
  useEffect(() => {
    setMessages([INITIAL_CHAT_MESSAGE]);
    setInput('');
  }, [user?.id, user?.role, isAuthenticated]);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open]);

  if (pathname === '/login' || pathname === '/register') {
    return null;
  }

  const isHR = Boolean(mounted && isAuthenticated && user && (user.role === 'HR' || user.role === 'MANAGER'));
  const isEmployee = Boolean(mounted && isAuthenticated && user && user.role === 'EMPLOYEE');

  const roleBadge = isHR
    ? 'Quyền HR · Toàn bộ kho tri thức'
    : isEmployee
      ? 'Quyền Nhân viên · Sổ tay Nội bộ'
      : 'Ứng viên · FAQ Tuyển dụng';

  const quickPrompts = isHR
    ? [
        'Quy trình duyệt Bán tự động cho HR gồm mấy bước?',
        'Khung can thiệp Wellbeing theo mức điểm khảo sát?',
        'Chính sách tài trợ 100% chứng chỉ AWS & CKA?',
      ]
    : isEmployee
      ? [
          'Tôi có bao nhiêu ngày phép năm & Mental Health Day?',
          'Cách nhận tài khoản Slack, Jira & Email công ty?',
          'Chính sách làm việc Hybrid Remote 2 ngày/tuần?',
        ]
      : [
          'CV ứng tuyển trên UpCareer được chấm điểm thế nào?',
          'Ứng viên có cần đăng ký tài khoản để nộp CV không?',
        ];

  const handleSend = async (textOverride?: string) => {
    const q = (textOverride ?? input).trim();
    if (!q || sending) return;

    const historyPayload = messages.slice(-4).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages((prev) => [...prev, { role: 'user', content: q }]);
    if (!textOverride) setInput('');
    setSending(true);

    try {
      const res = await aiApi.chat(q, historyPayload);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.answer,
          citations: res.citations,
          latencyMs: res.latencyMs,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content:
            'Hiện tại Trợ Lý UpCareer đang tạm gián đoạn. Bạn có thể mở trang Kho Tri Thức & FAQ để tra cứu trực tiếp nhé!',
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className={
        open
          ? 'fixed inset-x-3 bottom-3 sm:inset-x-auto sm:bottom-5 sm:right-5 z-50 font-sans'
          : 'fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-50 font-sans'
      }
    >
      {open ? (
        <div className="w-full sm:w-[410px] max-h-[82dvh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
          {/* Header */}
          <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white px-4 py-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-indigo-600/90 border border-indigo-400/40 flex items-center justify-center">
                <Bot className="w-5 h-5 text-white" />
              </div>
              <div>
                <div className="text-xs font-extrabold flex items-center gap-1.5">
                  <span>Trợ Lý UpCareer</span>
                  <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                </div>
                <div className="text-[10px] text-indigo-200 font-mono flex items-center gap-1">
                  <Cpu className="w-3 h-3" />
                  <span>{roleBadge}</span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <Link
                href="/knowledge-base"
                onClick={() => setOpen(false)}
                className="p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition"
                title="Mở toàn trang Kho Tri Thức & FAQ"
              >
                <ExternalLink className="w-4 h-4" />
              </Link>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition cursor-pointer"
                aria-label="Đóng cửa sổ chat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-slate-50/70 min-h-[240px] sm:min-h-[290px] max-h-[52dvh] sm:max-h-[410px]">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-indigo-600 text-white rounded-br-sm'
                      : 'bg-white text-slate-800 border border-slate-200/90 shadow-2xs rounded-bl-sm'
                  }`}
                >
                  {m.content}
                </div>
                {m.citations && m.citations.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1 max-w-[90%]">
                    {Array.from(
                      new Map(m.citations.map((c) => [c.sourceCode, c])).values(),
                    ).map((c) => (
                      <Link
                        key={c.sourceCode}
                        href="/knowledge-base"
                        onClick={() => setOpen(false)}
                        className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 max-w-[220px] truncate"
                        title={c.title}
                      >
                        <BookOpen className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate">{c.title}</span>
                      </Link>
                    ))}
                    {m.latencyMs && (
                      <span className="text-[10px] text-slate-400 font-mono self-center">
                        · {(m.latencyMs / 1000).toFixed(1)}s
                      </span>
                    )}
                  </div>
                )}
              </div>
            ))}
            {sending && (
              <div className="flex items-center gap-2 text-xs text-indigo-600 bg-white border border-indigo-100 rounded-xl px-3 py-2 w-fit">
                <Sparkles className="w-3.5 h-3.5 animate-spin" />
                <span>Trợ Lý UpCareer đang tìm câu trả lời...</span>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Quick Chips */}
          <div className="px-3 py-2 bg-white border-t border-slate-100 flex gap-1.5 overflow-x-auto scrollbar-none">
            {quickPrompts.map((p, i) => (
              <button
                key={i}
                type="button"
                disabled={sending}
                onClick={() => handleSend(p)}
                className="shrink-0 text-[11px] font-medium px-2.5 py-1 rounded-full bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-slate-700 transition cursor-pointer"
              >
                {p}
              </button>
            ))}
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="p-2.5 bg-white border-t border-slate-200 flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Hỏi quy chế, phúc lợi, FAQ..."
              className="flex-1 min-w-0 text-base sm:text-xs px-3 py-2.5 sm:py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 flex items-center justify-center p-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50 transition cursor-pointer shrink-0"
              aria-label="Gửi câu hỏi"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="group flex items-center gap-2.5 pl-3.5 pr-4 py-3 rounded-full bg-gradient-to-r from-indigo-600 to-violet-700 hover:from-indigo-700 hover:to-violet-800 text-white shadow-xl shadow-indigo-900/25 transition-all hover:scale-105 cursor-pointer border border-indigo-400/30"
          title="Trò chuyện với Trợ Lý UpCareer"
        >
          <div className="relative">
            <Bot className="w-5 h-5" />
            <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-indigo-700" />
          </div>
          <span className="text-xs font-extrabold tracking-tight">Trợ Lý UpCareer</span>
        </button>
      )}
    </div>
  );
};
