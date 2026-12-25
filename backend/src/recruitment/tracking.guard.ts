import {
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { verifyAction } from './action-links.js';

/** Candidates have no account; their private link proves who they are. */
@Injectable()
export class TrackingGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    verifyAction(req.headers['x-tracking-token'], req.params.id, 'track');
    return true;
  }
}
