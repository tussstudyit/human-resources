import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { RecruitmentController } from './recruitment.controller.js';
import { RecruitmentService } from './recruitment.service.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';

describe('All-job candidate list', () => {
  it('requires authenticated HR or manager access', () => {
    const route = RecruitmentController.prototype.getAllCandidates;
    expect(Reflect.getMetadata(GUARDS_METADATA, route)).toEqual([JwtAuthGuard, RolesGuard]);
    expect(Reflect.getMetadata('roles', route)).toEqual(['HR', 'MANAGER']);
  });

  it('loads candidates across jobs in one query, with unscored profiles last', async () => {
    const rows = [{ id: 'scored', jobId: 'closed-job', matchScore: 75 }, { id: 'pending', jobId: 'open-job', matchScore: null }];
    const findMany = vi.fn().mockResolvedValue(rows);
    const service = new RecruitmentService({ candidate: { findMany } } as never, {} as never);
    expect(await service.getAllCandidates()).toEqual(rows);
    expect(findMany).toHaveBeenCalledExactlyOnceWith({
      include: { _count: { select: { visionChecks: true } } },
      orderBy: { matchScore: { sort: 'desc', nulls: 'last' } },
    });
  });
});

it('retains all applications when a job has candidates',async()=>{
  const remove=vi.fn();
  const tx={$queryRaw:vi.fn(),jobPost:{findUnique:async()=>({id:'job'}),delete:remove},candidate:{count:async()=>1}};
  const service=new RecruitmentService({$transaction:async(fn:any)=>fn(tx)} as never,{} as never);
  await expect(service.deleteJob('job')).rejects.toThrow('đóng tin');
  expect(remove).not.toHaveBeenCalled();
});
it('counts declined profiles, failures and HR review without treating null scores as zero',async()=>{
 const rows=[{aiStatus:'DONE',matchScore:80,parsedSkillsJson:{rejection:{status:'REJECTED'}}},{aiStatus:'FAILED',matchScore:null},{aiStatus:'DONE',matchScore:null,parsedSkillsJson:{evaluation:{status:'NEEDS_REVIEW'}}}].map(row=>({...row,updatedAt:new Date()}));
 const service=new RecruitmentService({jobPost:{count:async()=>1},candidate:{findMany:async()=>rows}} as never,{} as never);
 vi.spyOn(service,'automationHealth').mockResolvedValue({ready:false});
 const stats=await service.getStats();
 expect(stats.pipeline).toMatchObject({rejected:1,failed:1,review:1,pending:0});
 expect(stats.avgMatchScore).toBe(80);
 expect(stats.recentEvaluations.map(c=>c.stage)).toEqual(['REJECTED','FAILED','NEEDS_REVIEW']);
});
