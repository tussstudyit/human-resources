'use client';

import React from 'react';
import {
  Search,
  MapPin,
  Layers,
  CodeXml,
  Check,
  ChartNoAxesColumnIncreasing,
} from 'lucide-react';
import {
  POPULAR_TECH_KEYWORDS,
  VIETNAM_LOCATIONS,
  JOB_LEVELS,
} from '@/data/topdevMockData';

interface HeroSearchProps {
  skills?: string[];
  count?: number;
  keyword: string;
  setKeyword: (val: string) => void;
  location: string;
  setLocation: (val: string) => void;
  level: string;
  setLevel: (val: string) => void;
  selectedSkill: string;
  setSelectedSkill: (val: string) => void;
  onSearchSubmit: () => void;
  onOpenReportModal: () => void;
}

export const HeroSearch: React.FC<HeroSearchProps> = ({
  skills = POPULAR_TECH_KEYWORDS.slice(0, 6),
  count,
  keyword,
  setKeyword,
  location,
  setLocation,
  level,
  setLevel,
  selectedSkill,
  setSelectedSkill,
  onSearchSubmit,
}) => {
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearchSubmit();
  };

  const handleTagClick = (tag: string) => {
    if (selectedSkill === tag) {
      setSelectedSkill('');
    } else {
      setSelectedSkill(tag);
    }
    onSearchSubmit();
  };

  return (
    <section
      id="hero"
      className="relative isolate overflow-hidden bg-[#0e1c37] text-white"
      style={{
        backgroundImage:
          'radial-gradient(ellipse at 85% 20%, #264578, transparent 55%)',
      }}
    >
      <div className="relative mx-auto max-w-7xl px-4 py-9 sm:px-6 sm:py-12 lg:px-8">
        <div
          aria-hidden
          className="absolute top-2 right-[13%] -z-10 hidden h-44 w-52 lg:block"
        >
          {[260, 390, 540].map((size) => (
            <div
              key={size}
              className="absolute left-1/2 top-1/2 -translate-1/2 rounded-full border border-white/10"
              style={{ width: size, height: size }}
            />
          ))}
          <div className="absolute top-7 left-10 h-32 w-40 rotate-12 rounded-2xl border border-white/40 bg-blue-300/25" />
          <div className="absolute top-7 left-4 w-40 -rotate-6 space-y-3 rounded-2xl border border-white bg-gradient-to-b from-white to-blue-100 p-4 shadow-2xl">
            <div className="flex items-center gap-3">
              <CodeXml className="rounded-xl bg-rose-600 p-2" size={42} />
              <div className="grid gap-2">
                <div className="h-2 w-16 rounded bg-slate-700" />
                <div className="h-1.5 w-10 rounded bg-slate-300" />
              </div>
            </div>
            <div className="h-1.5 rounded bg-blue-200" />
            <div className="h-1.5 w-4/5 rounded bg-blue-200" />
            <div className="h-1.5 w-3/5 rounded bg-blue-200" />
          </div>
          <Check
            size={44}
            className="absolute right-1 top-16 rounded-full bg-teal-500 p-2 shadow-lg ring-4 ring-white"
            strokeWidth={3}
          />
          <ChartNoAxesColumnIncreasing
            size={42}
            className="absolute bottom-6 -left-4 -rotate-12 rounded-xl bg-blue-500 p-2 shadow-lg"
          />
        </div>
        <div className="flex items-center gap-2.5 text-sm font-medium text-blue-100">
          <span className="size-2 rounded-full bg-teal-300 ring-4 ring-teal-300/10" />
          {count ? count + ' vị trí đang mở' : 'Việc làm công nghệ'}
        </div>
        <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-[40px] lg:text-[44px]">
          Tìm việc IT theo{' '}
          <span className="text-rose-300">kỹ năng của bạn</span>
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-blue-100">
          Xem yêu cầu, kiểm tra CV và theo dõi hồ sơ sau khi nộp.
        </p>
        <form
          onSubmit={handleSubmit}
          className="mt-7 grid items-center gap-2 rounded-2xl bg-white p-2 text-sm text-slate-700 shadow-xl sm:grid-cols-2 md:grid-cols-[minmax(0,1fr)_185px_178px_auto]"
        >
          <label className="flex items-center gap-3 rounded-xl bg-slate-50 px-4 sm:col-span-2 md:col-span-1 md:bg-white">
            <Search size={20} className="shrink-0 text-slate-500" />
            <input
              type="search"
              aria-label="Từ khóa việc làm"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="Vị trí, kỹ năng hoặc công ty"
              className="min-w-0 flex-1 py-3.5 text-base"
            />
          </label>
          {(
            [
              [MapPin, 'Địa điểm', location, setLocation, VIETNAM_LOCATIONS],
              [Layers, 'Cấp bậc', level, setLevel, JOB_LEVELS],
            ] as const
          ).map(([Icon, label, value, update, options]) => (
            <label
              key={label}
              className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 md:rounded-none md:border-l md:border-slate-200 md:bg-white"
            >
              <Icon size={18} className="shrink-0 text-slate-500" />
              <select
                aria-label={label}
                value={value}
                onChange={(e) => update(e.target.value)}
                className="w-full min-w-0 cursor-pointer truncate py-3.5"
              >
                {options.map((option) => (
                  <option key={option}>{option}</option>
                ))}
              </select>
            </label>
          ))}
          <button className="flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-rose-700 px-7 py-3.5 text-base font-semibold text-white hover:bg-rose-800 sm:col-span-2 md:col-span-1">
            <Search size={18} />
            Tìm việc
          </button>
        </form>
        {skills.length > 0 && (
          <div className="mt-5 flex flex-wrap items-center gap-2 text-sm">
            <span className="mr-1 text-blue-100">Tìm nhanh</span>
            {skills.map((s) => (
              <button
                key={s}
                aria-pressed={selectedSkill === s}
                className="cursor-pointer rounded-full border border-white/25 px-3 py-1.5 hover:bg-white/10 aria-pressed:bg-white aria-pressed:text-slate-900"
                onClick={() => handleTagClick(s)}
              >
                {s}
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
