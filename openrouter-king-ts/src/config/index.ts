import dotenv from 'dotenv';
import path from 'path';
import { AppConfig } from '../types';

// 加载环境变量
dotenv.config();

export const config: AppConfig = {
  // 服务器配置
  port: parseInt(process.env.PORT || '4567', 10),
  host: process.env.HOST || '0.0.0.0',
  
  // 数据库配置
  dbPath: process.env.DB_PATH || path.join(process.cwd(), 'data', 'app.db'),
  
  // Session配置
  sessionSecret: process.env.SESSION_SECRET || 'rebuild-minimal-secret-ts',
  
  // 管理员配置
  adminPassword: process.env.ADMIN_PASSWORD || 'Kuns123456.',
  
  // 日志配置
  logLevel: process.env.LOG_LEVEL || 'info',
  logFile: process.env.LOG_FILE || path.join(process.cwd(), 'logs', 'app.log'),
  
  // 扫描配置
  defaultScanInterval: parseInt(process.env.DEFAULT_SCAN_INTERVAL || '120', 10),
  defaultMaxResults: parseInt(process.env.DEFAULT_MAX_RESULTS || '200', 10),
  
  // GitHub API配置
  githubApiUrl: process.env.GITHUB_API_URL || 'https://api.github.com',
  githubRawUrl: process.env.GITHUB_RAW_URL || 'https://raw.githubusercontent.com',
  
  // 验证API配置
  openrouterApiUrl: process.env.OPENROUTER_API_URL || 'https://openrouter.ai/api/v1',
  openaiApiUrl: process.env.OPENAI_API_URL || 'https://api.openai.com/v1',
  anthropicApiUrl: process.env.ANTHROPIC_API_URL || 'https://api.anthropic.com/v1',
  geminiApiUrl: process.env.GEMINI_API_URL || 'https://generativelanguage.googleapis.com/v1beta',
  
  // 环境
  isDevelopment: process.env.NODE_ENV === 'development',
  isProduction: process.env.NODE_ENV === 'production'
};

// 验证必要的配置
export function validateConfig(): void {
  const requiredEnvVars = ['PORT', 'DB_PATH', 'SESSION_SECRET'];
  const missing = requiredEnvVars.filter(envVar => !process.env[envVar] && !getDefaultValue(envVar));
  
  if (missing.length > 0) {
    console.warn(`Warning: Missing environment variables: ${missing.join(', ')}`);
    console.warn('Using default values. Consider setting these in your .env file.');
  }
}

function getDefaultValue(envVar: string): string | undefined {
  const defaults: Record<string, string> = {
    'PORT': '4567',
    'DB_PATH': path.join(process.cwd(), 'data', 'app.db'),
    'SESSION_SECRET': 'rebuild-minimal-secret-ts'
  };
  return defaults[envVar];
}

// 导出常量
export const CONSTANTS = {
  // 默认查询列表
  DEFAULT_QUERIES: [
    // OpenRouter 专项查询 (40%)
    '"sk-or-v1-" filename:.env',
    '"sk-or-" filename:.env',
    '"OPENROUTER_API_KEY" filename:.env',
    '"sk-or-v1-" extension:py',
    '"sk-or-" extension:js',
    '"sk-or-" filename:.env.local',
    '"sk-or-" filename:.env.production',
    '"openrouter" extension:env',
    '"sk-or-v1-" extension:json',
    '"OPENROUTER_API_KEY" extension:py',

    // Gemini 查询 (40%)
    '"AIza" filename:.env',
    '"GEMINI_API_KEY" filename:.env',
    '"GOOGLE_API_KEY" filename:.env',
    '"AIza" extension:js',
    '"AIza" extension:py',
    '"GEMINI_API_KEY" extension:py',
    '"GOOGLE_API_KEY" extension:js',
    '"AIza" filename:.env.local',
    '"AIza" filename:.env.production',
    '"gemini" extension:env',

    // OpenAI 查询 (10%)
    '"sk-proj-" filename:.env',
    '"OPENAI_API_KEY" filename:.env',
    '"sk-proj-" extension:py',

    // Anthropic 查询 (10%)
    '"sk-ant-" filename:.env',
    '"ANTHROPIC_API_KEY" filename:.env'
  ],

  // 文件类型
  FILE_TYPES: [
    'filename:.env', 'filename:.env.local', 'filename:.env.production', 'filename:.env.staging',
    'filename:.env.development', 'filename:.env.example', 'filename:config.env',
    'extension:py', 'extension:js', 'extension:ts', 'extension:json', 'extension:yaml',
    'extension:yml', 'extension:toml', 'extension:ini', 'extension:conf'
  ],

  // 仓库特征
  REPO_FEATURES: [
    'language:Python', 'language:JavaScript', 'language:TypeScript', 'language:Go',
    'language:Rust', 'language:Java', 'language:PHP', 'language:Ruby',
    'topic:ai', 'topic:ml', 'topic:api', 'topic:bot', 'topic:web', 'topic:app'
  ],

  // 黑名单关键词
  BLACKLIST: ['docs', 'doc', 'example', 'examples', 'sample', 'samples', 'test', 'tests', 'spec', 'demo'],

  // 占位符指示器
  PLACEHOLDER_INDICATORS: [
    'example', 'demo', 'test', 'placeholder', 'your_', 'replace',
    '...', 'xxx', 'yyy', 'zzz', 'sample', 'template'
  ]
};