export interface APIKey {
  id: number;
  keyValue: string;
  keyType: 'openrouter' | 'openai' | 'anthropic' | 'gemini';
  status: string;
  foundAt: string;
  lastChecked?: string;
  balance: number;
}

export interface ScannerConfig {
  githubTokens: string[];
  scanQueries: string[];
  scanInterval: number;
  maxResultsPerQuery: number;
  preferRecent: boolean;
  recentDays: number;
}

export interface ScannerStatus {
  isRunning: boolean;
  lastScanStart?: string;
  lastScanEnd?: string;
  currentQuery?: string;
  scannedCount: number;
  keysFoundSession: number;
  errors: string[];
}

export interface GitHubSearchResult {
  items: GitHubItem[];
  totalCount: number;
}

export interface GitHubItem {
  sha: string;
  path: string;
  repository: {
    fullName: string;
    pushedAt?: string;
  };
}

export interface ValidationResult {
  keyValue: string;
  keyType: string;
  statusCode: number;
  isValid: boolean;
  balance?: number;
}

export interface StatsData {
  byType: Record<string, number>;
  byStatus: Record<string, number>;
  totalValid: number;
  total429: number;
  totalForbidden: number;
  openrouterUsageTotal: number;
  trendTotal: Record<string, number>;
  trendValid: Record<string, number>;
  trend429: Record<string, number>;
}

export interface KeyFilters {
  keyType?: string;
  status?: string;
  limit?: number;
  offset?: number;
}

export interface DatabaseRow {
  id: number;
  key_value: string;
  key_type: string;
  status: string;
  found_at: string;
  last_checked?: string;
  balance: number;
}

export interface SettingRow {
  k: string;
  v: string;
}

export interface MetricRow {
  bucket: string;
  total: number;
  gemini_valid: number;
  gemini_429: number;
}

export interface ScanResult {
  scannedFiles: number;
  keysFound: number;
  errors: string[];
}

export interface TokenRotatorConfig {
  tokens: string[];
  rateLimitedTokens: Set<string>;
  lastResetTime: number;
  currentIndex: number;
}

export interface ProviderPatterns {
  openrouter: RegExp;
  openai: RegExp;
  anthropic: RegExp;
  gemini: RegExp;
}

export interface ValidationConfig {
  openrouter: {
    url: string;
    headers: (key: string) => Record<string, string>;
    payload: any;
  };
  openai: {
    url: string;
    headers: (key: string) => Record<string, string>;
    payload: any;
  };
  anthropic: {
    url: string;
    headers: (key: string) => Record<string, string>;
    payload: any;
  };
  gemini: {
    url: string;
    headers: (key: string) => Record<string, string>;
    payload: any;
  };
}

export interface AppConfig {
  port: number;
  host: string;
  dbPath: string;
  sessionSecret: string;
  adminPassword: string;
  logLevel: string;
  logFile: string;
  defaultScanInterval: number;
  defaultMaxResults: number;
  githubApiUrl: string;
  githubRawUrl: string;
  openrouterApiUrl: string;
  openaiApiUrl: string;
  anthropicApiUrl: string;
  geminiApiUrl: string;
  isDevelopment: boolean;
  isProduction: boolean;
}

export interface SessionData {
  isAdmin?: boolean;
  loginTime?: string;
}