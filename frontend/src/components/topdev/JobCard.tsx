'use client';

import React from 'react';
import { Job } from '@/types/topdev';
import {
  Bookmark,
  MapPin,
  Briefcase,
  ArrowUpRight,
  CodeXml,
} from 'lucide-react';

interface JobCardProps {
  job: Job;
  isSaved: boolean;
  onToggleSave: (jobId: string) => void;
  onSelectJob: (job: Job) => void;
  onQuickApply: (job: Job) => void;
  onSelectSkill: (skill: string) => void;
}

export const JobCard: React.FC<JobCardProps> = ({
  job,
  isSaved,
  onToggleSave,
  onSelectJob,
  onQuickApply,
  onSelectSkill,
}) => {
  return (
    <article className="flex min-w-0 flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600 shadow-xs transition hover:border-slate-300 hover:shadow-md">
      <header className="flex items-start gap-3">
        <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-700">
          <CodeXml size={24} />
        </div>
        <div className="min-w-0 flex-1">
          <p title={job.company.name} className="mb-1 truncate text-[13px]">
            {job.company.name}
          </p>
          <h3>
            <button
              className="cursor-pointer text-left text-lg leading-snug font-bold tracking-tight text-slate-900 hover:text-rose-700 [overflow-wrap:anywhere]"
              onClick={() => onSelectJob(job)}
            >
              {job.title}
            </button>
          </h3>
        </div>
        <button
          aria-label={isSaved ? 'Bỏ lưu việc làm' : 'Lưu việc làm'}
          aria-pressed={isSaved}
          onClick={() => onToggleSave(job.id)}
          className="cursor-pointer p-1 hover:text-rose-700 aria-pressed:text-rose-700"
        >
          <Bookmark size={20} fill={isSaved ? 'currentColor' : 'none'} />
        </button>
      </header>
      <div className="space-y-2">
        <p className="text-base font-semibold text-rose-700">
          {job.salary.display}
        </p>
        <p className="flex items-center gap-2">
          <MapPin size={16} />
          {job.location} · {job.workType}
        </p>
        <p className="flex items-center gap-2">
          <Briefcase size={16} />
          {job.level} · {job.postedTime}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {job.skills.slice(0, 4).map((skill) => (
          <button
            key={skill}
            className="cursor-pointer rounded-lg bg-slate-100 px-2.5 py-1.5 text-[13px] font-medium text-slate-700 hover:bg-rose-50 hover:text-rose-700"
            onClick={() => onSelectSkill(skill)}
          >
            {skill}
          </button>
        ))}
        {job.skills.length > 4 && (
          <button
            onClick={() => onSelectJob(job)}
            className="cursor-pointer text-sm hover:underline"
          >
            +{job.skills.length - 4}
          </button>
        )}
      </div>
      <footer className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
        <button
          onClick={() => onSelectJob(job)}
          className="flex cursor-pointer items-center gap-1 py-2 font-medium hover:text-rose-700"
        >
          Xem chi tiết JD <ArrowUpRight size={15} />
        </button>
        <button
          onClick={() => onQuickApply(job)}
          className="cursor-pointer rounded-lg bg-slate-900 px-3.5 py-2.5 font-semibold text-white hover:bg-rose-700"
        >
          Ứng tuyển ngay
        </button>
      </footer>
    </article>
  );
};
