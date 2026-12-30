import { Body, ConflictException, Controller, HttpCode, Post, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Transform } from 'class-transformer';
import { IsEmail, IsString, Length } from 'class-validator';
import { compare, hash } from 'bcrypt';
import { QueryFailedError, Repository } from 'typeorm';
import { User } from '../db/entities';
import { Public } from './identity';

class Credentials {
  @Transform(({ value }) => typeof value === 'string' ? value.trim().toLowerCase() : value)
  @IsEmail() email: string;

  @IsString() @Length(8, 72) password: string;
}

@Controller('auth')
export class AuthController {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly jwt: JwtService,
  ) {}

  @Public() @Post('register')
  async register(@Body() dto: Credentials) {
    try {
      const user = await this.users.save({
        email: dto.email,
        passwordHash: await hash(dto.password, 12),
      });
      return { id: user.id, email: user.email };
    } catch (error) {
      if (error instanceof QueryFailedError && error.driverError.code === '23505') {
        throw new ConflictException('Email already registered');
      }
      throw error;
    }
  }

  @Public() @Post('login') @HttpCode(200)
  async login(@Body() dto: Credentials) {
    const user = await this.users.findOne({
      where: { email: dto.email },
      select: { id: true, role: true, passwordHash: true },
    });
    if (!user || !(await compare(dto.password, user.passwordHash))) throw new UnauthorizedException();
    return { accessToken: await this.jwt.signAsync({ sub: user.id, role: user.role }) };
  }
}
