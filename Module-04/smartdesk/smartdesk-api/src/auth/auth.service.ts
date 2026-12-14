import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { createHash, randomUUID } from 'node:crypto';
import { DRIZZLE_DB, type AppDb } from '../db/db.module.js';
import { refreshTokens } from '../db/schema.js';
import { JwtUserPayload, UserRole } from './decorators/auth.decorators.js';
import { LoginDto, RegisterDto } from './dto/auth.dto.js';

export type StoredUser = {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  createdAt: string;
};

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly usersById = new Map<string, StoredUser>();
  private readonly userIdByEmail = new Map<string, string>();

  private readonly accessSecret: string;
  private readonly refreshSecret: string;
  private readonly accessExpiresIn: string;
  private readonly refreshExpiresIn: string;

  constructor(
    @Inject(DRIZZLE_DB) private readonly db: AppDb,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {
    this.accessSecret = this.configService.get<string>(
      'JWT_ACCESS_SECRET',
      'change-me-access-secret',
    );
    this.refreshSecret = this.configService.get<string>(
      'JWT_REFRESH_SECRET',
      'change-me-refresh-secret',
    );
    this.accessExpiresIn = this.configService.get<string>(
      'JWT_ACCESS_EXPIRES_IN',
      '15m',
    );
    this.refreshExpiresIn = this.configService.get<string>(
      'JWT_REFRESH_EXPIRES_IN',
      '7d',
    );
  }

  async onModuleInit(): Promise<void> {
    await this.seedDefaultUsers();
  }

  private async seedDefaultUsers(): Promise<void> {
    const seeds: Array<{
      name: string;
      email: string;
      password: string;
      role: UserRole;
    }> = [
      {
        name: 'System Admin',
        email: 'admin@smartdesk.local',
        password: 'AdminPassword123!',
        role: 'ADMIN',
      },
      {
        name: 'Support Agent',
        email: 'agent@smartdesk.local',
        password: 'AgentPassword123!',
        role: 'AGENT',
      },
      {
        name: 'Sample Customer',
        email: 'customer@smartdesk.local',
        password: 'CustomerPassword123!',
        role: 'CUSTOMER',
      },
    ];

    for (const seed of seeds) {
      const normalized = seed.email.toLowerCase();
      if (!this.userIdByEmail.has(normalized)) {
        const id = randomUUID();
        const passwordHash = await argon2.hash(seed.password, {
          type: argon2.argon2id,
        });
        const user: StoredUser = {
          id,
          name: seed.name,
          email: normalized,
          passwordHash,
          role: seed.role,
          createdAt: new Date().toISOString(),
        };
        this.usersById.set(id, user);
        this.userIdByEmail.set(normalized, id);
      }
    }
  }

  async register(dto: RegisterDto) {
    const normalizedEmail = dto.email.trim().toLowerCase();
    if (this.userIdByEmail.has(normalizedEmail)) {
      throw new ConflictException('Email is already registered');
    }

    const id = randomUUID();
    const passwordHash = await argon2.hash(dto.password, {
      type: argon2.argon2id,
    });

    const user: StoredUser = {
      id,
      name: dto.name.trim(),
      email: normalizedEmail,
      passwordHash,
      role: 'CUSTOMER',
      createdAt: new Date().toISOString(),
    };

    this.usersById.set(id, user);
    this.userIdByEmail.set(normalizedEmail, id);

    const tokens = await this.issueTokenPair(user);
    return {
      user: this.sanitizeUser(user),
      ...tokens,
    };
  }

  async login(dto: LoginDto) {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const userId = this.userIdByEmail.get(normalizedEmail);
    const user = userId ? this.usersById.get(userId) : undefined;

    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const validPassword = await argon2.verify(user.passwordHash, dto.password);
    if (!validPassword) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const tokens = await this.issueTokenPair(user);
    return {
      user: this.sanitizeUser(user),
      ...tokens,
    };
  }

  async refresh(refreshToken: string) {
    let payload: JwtUserPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtUserPayload>(
        refreshToken,
        { secret: this.refreshSecret },
      );
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    if (!payload.jti) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const now = new Date();
    const incomingHash = hashToken(refreshToken);

    const user = await this.db.transaction(async (tx) => {
      const [stored] = await tx
        .select()
        .from(refreshTokens)
        .where(
          and(
            eq(refreshTokens.tokenId, payload.jti!),
            isNull(refreshTokens.revokedAt),
            gt(refreshTokens.expiresAt, now),
          ),
        );

      if (!stored || stored.tokenHash !== incomingHash) {
        throw new UnauthorizedException('Invalid or expired refresh token');
      }

      await tx
        .update(refreshTokens)
        .set({ revokedAt: now })
        .where(eq(refreshTokens.tokenId, payload.jti!));

      const foundUser = this.usersById.get(payload.sub);
      if (!foundUser) {
        throw new UnauthorizedException('User no longer exists');
      }

      return foundUser;
    });

    const tokens = await this.issueTokenPair(user);
    return {
      user: this.sanitizeUser(user),
      ...tokens,
    };
  }

  async logout(refreshToken?: string): Promise<{ message: string }> {
    if (refreshToken) {
      try {
        const payload = await this.jwtService.verifyAsync<JwtUserPayload>(
          refreshToken,
          { secret: this.refreshSecret },
        );
        if (payload.jti) {
          await this.db
            .update(refreshTokens)
            .set({ revokedAt: new Date() })
            .where(
              and(
                eq(refreshTokens.tokenId, payload.jti),
                isNull(refreshTokens.revokedAt),
              ),
            );
        }
      } catch {
        // Ignore already-expired or invalid token on logout
      }
    }
    return { message: 'Logged out successfully' };
  }

  getProfile(userId: string) {
    const user = this.usersById.get(userId);
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    return this.sanitizeUser(user);
  }

  listUsers() {
    return Array.from(this.usersById.values()).map((user) =>
      this.sanitizeUser(user),
    );
  }

  getUsersByRole(role: UserRole) {
    return Array.from(this.usersById.values())
      .filter((user) => user.role === role)
      .map((user) => this.sanitizeUser(user));
  }

  updateUserRole(userId: string, role: UserRole) {
    const user = this.usersById.get(userId);
    if (!user) {
      throw new NotFoundException(`User ${userId} not found`);
    }

    const updated: StoredUser = {
      ...user,
      role,
    };
    this.usersById.set(userId, updated);
    return this.sanitizeUser(updated);
  }

  private async issueTokenPair(user: StoredUser) {
    const jti = randomUUID();
    const payload: JwtUserPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      jti,
    };

    const accessToken = await this.jwtService.signAsync(payload, {
      secret: this.accessSecret,
      expiresIn: this.accessExpiresIn as never,
    });

    const refreshToken = await this.jwtService.signAsync(payload, {
      secret: this.refreshSecret,
      expiresIn: this.refreshExpiresIn as never,
    });

    const ttlMs = this.parseDurationToMs(this.refreshExpiresIn, 7 * 86400_000);
    const expiresAt = new Date(Date.now() + ttlMs);

    await this.db.insert(refreshTokens).values({
      tokenId: jti,
      userId: user.id,
      tokenHash: hashToken(refreshToken),
      expiresAt,
      revokedAt: null,
    });

    return {
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
    };
  }

  private parseDurationToMs(value: string, fallbackMs: number): number {
    const match = /^(\d+)([smhd])$/i.exec(value.trim());
    if (!match) return fallbackMs;
    const amount = Number(match[1]);
    const unit = match[2].toLowerCase();
    const multipliers: Record<string, number> = {
      s: 1000,
      m: 60_000,
      h: 3_600_000,
      d: 86_400_000,
    };
    return amount * (multipliers[unit] ?? 1000);
  }

  private sanitizeUser(user: StoredUser) {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt,
    };
  }
}