'use client';

import React, { useState } from 'react';
import { Job } from '@/types/topdev';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  MapPin,
  Briefcase,
  Share2,
  Building2,
  Send,
} from 'lucide-react';

interface TopDevJobDetailViewProps {
  job: Job;
  saved?: boolean;
  onSave?: () => void;
  allJobs?: Job[];
  onApplyClick: () => void;
  applicationForm?: React.ReactNode;
  onBack?: () => void;
  onSelectRelatedJob?: (job: Job) => void;
  savedIds?: string[];
  onToggleSaved?: (id: string) => void;
}

export const TopDevJobDetailView: React.FC<TopDevJobDetailViewProps> = ({
  job,
  saved,
  onSave,
  allJobs = [],
  onApplyClick,
  applicationForm,
  onBack,
  onSelectRelatedJob,
  savedIds,
  onToggleSaved,
}) => {
  const [localSaved, setIsSaved] = useState(false);
  const isSaved = saved ?? localSaved;
  const [savedRelatedIds, setSavedRelatedIds] = useState<string[]>([]);
  const [copiedShare, setCopiedShare] = useState(false);

  // Filter related jobs from the real backend jobs list (exclude current job)
  const relatedJobs = allJobs.filter((j) => j.id !== job.id).slice(0, 3);

  const toggleSaveRelated = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (onToggleSaved) return onToggleSaved(id);
    if (savedRelatedIds.includes(id)) {
      setSavedRelatedIds(savedRelatedIds.filter((i) => i !== id));
    } else {
      setSavedRelatedIds([...savedRelatedIds, id]);
    }
  };

  const [shareError, setShareError] = useState(false);
  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setShareError(false);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2500);
    } catch {
      setShareError(true);
    }
  };
  const sections = [
    [
      'Mô tả công việc',
      job.responsibilities?.length ? job.responsibilities : job.description,
    ],
    ['Yêu cầu ứng viên', job.requirements],
    ['Quyền lợi dành cho bạn', job.benefits],
  ] as const;
  const control =
    'flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold hover:border-rose-300 hover:text-rose-700';
  return (
    <main className="mx-auto w-full max-w-7xl px-4 pt-5 pb-12 text-slate-900 sm:px-6 lg:px-8 [&_button]:cursor-pointer [overflow-wrap:anywhere]">
      <button
        className="mb-4 flex items-center gap-2 py-2 text-sm font-medium text-slate-600 hover:text-rose-700"
        onClick={onBack}
      >
        <ArrowLeft size={16} />
        Quay lại danh sách việc làm
      </button>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(416px,1fr)]">
        <article
          id="job-detail-overview"
          className="min-w-0 scroll-mt-24 rounded-2xl border border-slate-200 bg-white shadow-xs"
        >
          <header className="rounded-t-2xl border-b border-slate-200 bg-gradient-to-br from-white to-indigo-50/50 p-5 sm:p-7">
            <div className="flex items-center gap-2 text-sm font-medium text-slate-600">
              <Building2 size={18} />
              <span>{job.company.name}</span>
            </div>
            <h1 className="mt-4 text-2xl font-bold tracking-tight sm:text-3xl">
              {job.title}
            </h1>
            <p className="mt-3 text-lg font-semibold text-rose-700">
              {job.salary.display}
            </p>
            <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-600">
              <span>
                <MapPin size={16} className="mr-1 inline" />
                {job.location} · {job.workType}
              </span>
              <span>
                <Briefcase size={16} className="mr-1 inline" />
                {job.level}
              </span>
              <span>{job.postedTime}</span>
            </div>
            {job.skills.length > 0 && (
              <div className="mt-5 flex flex-wrap gap-2">
                {job.skills.map((s) => (
                  <span
                    key={s}
                    className="rounded-lg bg-indigo-50 px-2.5 py-1 text-sm font-medium text-indigo-800"
                  >
                    {s}
                  </span>
                ))}
              </div>
            )}
            {job.remainingDays != null && (
              <p className="mt-4 text-sm text-rose-700">
                Hạn nộp hồ sơ sắp kết thúc trong{' '}
                <strong>{job.remainingDays} ngày</strong>
              </p>
            )}
            <div className="mt-6 flex flex-wrap gap-2">
              <button
                onClick={onApplyClick}
                className="flex items-center justify-center gap-2 rounded-xl bg-rose-700 px-5 py-3 text-sm font-semibold text-white hover:bg-rose-800"
              >
                <Send size={16} />
                Ứng tuyển ngay
              </button>
              <button
                aria-pressed={isSaved}
                className={control}
                onClick={onSave || (() => setIsSaved(!isSaved))}
              >
                <Bookmark size={16} fill={isSaved ? 'currentColor' : 'none'} />
                {isSaved ? 'Đã lưu' : 'Lưu tin'}
              </button>
              <button className={control} onClick={handleShare}>
                <Share2 size={16} />
                {copiedShare ? 'Đã sao chép' : 'Chia sẻ'}
              </button>
            </div>
            {shareError && (
              <p role="alert" className="mt-2 text-sm">
                Vui lòng sao chép liên kết trên thanh địa chỉ.
              </p>
            )}
          </header>
          <div className="divide-y divide-slate-100 px-5 sm:px-7">
            {sections.map(([title, items]) => (
              <section key={title} className="py-6">
                <h2 className="text-xl font-bold tracking-tight">{title}</h2>
                <ul className="mt-3 list-disc space-y-2 pl-5 text-[15px] leading-7 text-slate-700 marker:text-rose-600">
                  {items.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </section>
            ))}
            {job.company.size && !job.isRealFromBackend && (
              <p className="py-5 text-sm">{job.company.size}</p>
            )}
          </div>
        </article>
        <div className="min-w-0 lg:row-span-2">{applicationForm}</div>
        {relatedJobs.length > 0 && (
          <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
            <h2 className="mb-3 text-xl font-bold">Việc làm khác</h2>
            {relatedJobs.map((j) => {
              const checked = (savedIds || savedRelatedIds).includes(j.id);
              return (
                <div
                  key={j.id}
                  className="flex items-center gap-3 border-t border-slate-100 py-3"
                >
                  <button
                    className="flex-1 text-left font-semibold hover:text-rose-700"
                    onClick={() => onSelectRelatedJob?.(j)}
                  >
                    {j.title}
                    <ArrowRight className="ml-2 inline" size={15} />
                  </button>
                  <button
                    className="p-2"
                    aria-pressed={checked}
                    aria-label={'Lưu ' + j.title}
                    onClick={(e) => toggleSaveRelated(j.id, e)}
                  >
                    <Bookmark
                      size={18}
                      fill={checked ? 'currentColor' : 'none'}
                    />
                  </button>
                </div>
              );
            })}
          </section>
        )}
      </div>
    </main>
  );
};
