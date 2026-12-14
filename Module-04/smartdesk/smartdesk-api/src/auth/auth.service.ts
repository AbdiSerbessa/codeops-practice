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
import { and, asc, eq, gt, isNull } from 'drizzle-orm';
import { createHash, randomUUID } from 'node:crypto';
import { DRIZZLE_DB, type AppDb } from '../db/db.module.js';
import { refreshTokens, users } from '../db/schema.js';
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

type UserRow = typeof users.$inferSelect;

function toStoredUser(row: UserRow): StoredUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    passwordHash: row.passwordHash,
    role: row.role as UserRole,
    createdAt: row.createdAt.toISOString(),
  };
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class AuthService implements OnModuleInit {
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
      const [existing] = await this.db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, normalized));

      if (!existing) {
        const passwordHash = await argon2.hash(seed.password, {
          type: argon2.argon2id,
        });

        await this.db
          .insert(users)
          .values({
            id: randomUUID(),
            name: seed.name,
            email: normalized,
            passwordHash,
            role: seed.role,
          })
          .onConflictDoNothing({ target: users.email });
      }
    }
  }

  async register(dto: RegisterDto) {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const [existing] = await this.db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalizedEmail));

    if (existing) {
      throw new ConflictException('Email is already registered');
    }

    const passwordHash = await argon2.hash(dto.password, {
      type: argon2.argon2id,
    });

    const [inserted] = await this.db
      .insert(users)
      .values({
        id: randomUUID(),
        name: dto.name.trim(),
        email: normalizedEmail,
        passwordHash,
        role: 'CUSTOMER',
      })
      .returning();

    const user = toStoredUser(inserted);
    const tokens = await this.issueTokenPair(user);
    return {
      user: this.sanitizeUser(user),
      ...tokens,
    };
  }

  async login(dto: LoginDto) {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const [row] = await this.db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail));

    if (!row) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const validPassword = await argon2.verify(row.passwordHash, dto.password);
    if (!validPassword) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const user = toStoredUser(row);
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

      const [foundUser] = await tx
        .select()
        .from(users)
        .where(eq(users.id, payload.sub));

      if (!foundUser) {
        throw new UnauthorizedException('User no longer exists');
      }

      return toStoredUser(foundUser);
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

  async getProfile(userId: string) {
    const [row] = await this.db
      .select()
      .from(users)
      .where(eq(users.id, userId));

    if (!row) {
      throw new UnauthorizedException('User not found');
    }
    return this.sanitizeUser(toStoredUser(row));
  }

  async listUsers() {
    const rows = await this.db
      .select()
      .from(users)
      .orderBy(asc(users.createdAt));

    return rows.map((row) => this.sanitizeUser(toStoredUser(row)));
  }

  async getUsersByRole(role: UserRole) {
    const rows = await this.db
      .select()
      .from(users)
      .where(eq(users.role, role))
      .orderBy(asc(users.createdAt));

    return rows.map((row) => this.sanitizeUser(toStoredUser(row)));
  }

  async updateUserRole(userId: string, role: UserRole) {
    const [updated] = await this.db
      .update(users)
      .set({ role })
      .where(eq(users.id, userId))
      .returning();

    if (!updated) {
      throw new NotFoundException(`User ${userId} not found`);
    }

    return this.sanitizeUser(toStoredUser(updated));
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