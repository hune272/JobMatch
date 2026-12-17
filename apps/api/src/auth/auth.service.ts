import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { compare, hashSync } from 'bcryptjs';
import type { LoginRequest, TokenPair } from '@jobmatch/shared';
import { UsersService } from '../users/users.service';

export interface JwtPayload {
  sub: string;
  email: string;
  typ: 'access' | 'refresh';
}

// Compared against when the email is unknown, so both cases take the same time.
const DUMMY_HASH = hashSync('not-a-real-password', 12);

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    private readonly cfg: ConfigService,
  ) {}

  private get accessTtl() {
    return Number(this.cfg.get('JWT_ACCESS_TTL', 900));
  }
  private get refreshTtl() {
    return Number(this.cfg.get('JWT_REFRESH_TTL', 604800));
  }
  get accessSecret() {
    return this.cfg.getOrThrow<string>('JWT_ACCESS_SECRET');
  }
  private get refreshSecret() {
    return this.cfg.getOrThrow<string>('JWT_REFRESH_SECRET');
  }

  async login({ email, password }: LoginRequest): Promise<TokenPair> {
    const user = await this.users.findByEmail(email);
    const ok = await compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) throw new UnauthorizedException('Email sau parolă greșită');
    return this.issue(String(user._id), user.email);
  }

  async refresh(refreshToken: string): Promise<TokenPair> {
    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(refreshToken, {
        secret: this.refreshSecret,
      });
    } catch {
      throw new UnauthorizedException('Refresh token invalid');
    }
    if (payload.typ !== 'refresh') throw new UnauthorizedException('Refresh token invalid');
    const user = await this.users.findById(payload.sub);
    if (!user) throw new UnauthorizedException('Refresh token invalid');
    return this.issue(String(user._id), user.email);
  }

  async verifyAccess(token: string): Promise<JwtPayload> {
    const payload = await this.jwt.verifyAsync<JwtPayload>(token, { secret: this.accessSecret });
    if (payload.typ !== 'access') throw new Error('wrong token type');
    return payload;
  }

  private async issue(sub: string, email: string): Promise<TokenPair> {
    const [accessToken, refreshToken] = await Promise.all([
      this.jwt.signAsync(
        { sub, email, typ: 'access' },
        { secret: this.accessSecret, expiresIn: this.accessTtl },
      ),
      this.jwt.signAsync(
        { sub, email, typ: 'refresh' },
        { secret: this.refreshSecret, expiresIn: this.refreshTtl },
      ),
    ]);
    return { accessToken, refreshToken, tokenType: 'Bearer', expiresIn: this.accessTtl };
  }
}
