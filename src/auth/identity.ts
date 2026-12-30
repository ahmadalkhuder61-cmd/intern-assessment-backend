import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';

export interface Identity {
  sub: number;
  role: string;
}

export const Public = () => SetMetadata('public', true);
export const Actor = createParamDecorator((_: unknown, ctx: ExecutionContext): Identity =>
  ctx.switchToHttp().getRequest().user,
);
