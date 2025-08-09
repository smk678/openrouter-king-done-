import { logger } from '../utils/logger';

export class TokenRotator {
  private tokens: string[];
  private currentIndex: number;
  private rateLimitedTokens: Set<string>;
  private lastResetTime: number;

  constructor(tokens: string[]) {
    this.tokens = tokens.filter(token => token && token.trim().length > 0);
    this.currentIndex = 0;
    this.rateLimitedTokens = new Set();
    this.lastResetTime = Date.now();
    
    logger.info(`TokenRotator initialized with ${this.tokens.length} tokens`);
  }

  updateTokens(tokens: string[]): void {
    this.tokens = tokens.filter(token => token && token.trim().length > 0);
    this.currentIndex = 0;
    this.rateLimitedTokens.clear();
    
    logger.info(`TokenRotator updated with ${this.tokens.length} tokens`);
  }

  getNextToken(): string | null {
    if (this.tokens.length === 0) {
      logger.warn('No GitHub tokens available');
      return null;
    }

    // 每小时重置限流记录
    const now = Date.now();
    if (now - this.lastResetTime > 3600000) { // 1小时
      this.rateLimitedTokens.clear();
      this.lastResetTime = now;
      logger.info(`Rate limit tracking reset, available tokens: ${this.tokens.length}`);
    }

    // 找到可用的token
    let attempts = 0;
    while (attempts < this.tokens.length) {
      const token = this.tokens[this.currentIndex % this.tokens.length];
      this.currentIndex = (this.currentIndex + 1) % this.tokens.length;
      attempts++;

      if (!this.rateLimitedTokens.has(token)) {
        return token.trim();
      }
    }

    // 所有token都被限流，返回第一个（等待重置）
    logger.warn(`All ${this.tokens.length} tokens are rate limited, using first token`);
    return this.tokens.length > 0 ? this.tokens[0].trim() : null;
  }

  markTokenRateLimited(token: string): void {
    this.rateLimitedTokens.add(token);
    const available = this.tokens.length - this.rateLimitedTokens.size;
    logger.warn(`Token marked as rate limited. Available: ${available}/${this.tokens.length}`);
  }

  getAvailableTokenCount(): number {
    return this.tokens.length - this.rateLimitedTokens.size;
  }

  getTotalTokenCount(): number {
    return this.tokens.length;
  }

  getRateLimitedTokenCount(): number {
    return this.rateLimitedTokens.size;
  }

  getStatus(): {
    total: number;
    available: number;
    rateLimited: number;
    nextResetIn: number;
  } {
    const now = Date.now();
    const nextResetIn = Math.max(0, 3600000 - (now - this.lastResetTime));
    
    return {
      total: this.tokens.length,
      available: this.getAvailableTokenCount(),
      rateLimited: this.rateLimitedTokens.size,
      nextResetIn: Math.ceil(nextResetIn / 1000) // 秒
    };
  }
}