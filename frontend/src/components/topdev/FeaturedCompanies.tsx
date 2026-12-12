'use client';

import React from 'react';
import { Job } from '@/types/topdev';
import { SPOTLIGHT_COMPANIES } from '@/data/topdevMockData';
import { ArrowRight, Building2 } from 'lucide-react';

interface FeaturedCompaniesProps {
  onSelectCompany: (companyName: string) => void;
  jobs?: Job[];
}

export const FeaturedCompanies: React.FC<FeaturedCompaniesProps> = ({
  onSelectCompany,
  jobs = [],
}) => {
  const companies = SPOTLIGHT_COMPANIES.map((company) => ({
    ...company,
    openJobsCount: jobs.filter(
      (job) => job.isRealFromBackend && job.company.name === company.name,
    ).length,
  }));
  return (
    <section
      id="companies-section"
      className="scroll-mt-16 border-y border-slate-200 bg-white py-12"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 className="text-2xl font-bold tracking-tight text-slate-900">
          Khám phá các nhóm tuyển dụng
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          Chọn nhóm để xem những vị trí đang mở.
        </p>
        <div className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {companies.map((c) => (
            <button
              key={c.id}
              onClick={() => onSelectCompany(c.name)}
              className="group flex cursor-pointer flex-col items-start gap-3 rounded-2xl border border-slate-200 p-5 text-left text-sm text-slate-600 hover:border-rose-300"
            >
              <span className="flex items-center gap-3 font-semibold text-slate-900">
                <Building2
                  size={36}
                  className="shrink-0 rounded-lg bg-slate-100 p-2"
                />
                {c.name}
              </span>
              <span>{c.industry}</span>
              <span className="mt-auto flex w-full items-center justify-between font-semibold text-rose-700">
                {c.openJobsCount} việc làm đang tuyển <ArrowRight size={16} />
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
};
