import sqlite3 from 'sqlite3';
import { promisify } from 'util';
import path from 'path';
import fs from 'fs';
import { APIKey, KeyFilters, DatabaseRow, SettingRow, MetricRow } from '../types';
import { logger } from '../utils/logger';

export class Database {
  private db: sqlite3.Database;
  private dbPath: string;

  constructor(dbPath?: string) {
    this.dbPath = dbPath || path.join(process.cwd(), 'data', 'app.db');
    
    // 确保数据目录存在
    const dbDir = path.dirname(this.dbPath);
    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
    }
    
    this.db = new sqlite3.Database(this.dbPath);
    logger.info(`Database initialized at: ${this.dbPath}`);
  }

  async init(): Promise<void> {
    const run = promisify(this.db.run.bind(this.db));
    
    try {
      // 创建设置表
      await run(`CREATE TABLE IF NOT EXISTS settings (
        k TEXT PRIMARY KEY, 
        v TEXT
      )`);
      
      // 创建密钥表
      await run(`CREATE TABLE IF NOT EXISTS keys (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        key_value TEXT UNIQUE,
        key_type TEXT,
        status TEXT,
        found_at TEXT,
        last_checked TEXT,
        balance REAL DEFAULT 0
      )`);
      
      // 创建指标表
      await run(`CREATE TABLE IF NOT EXISTS metrics_minutely (
        bucket TEXT PRIMARY KEY,
        total INTEGER DEFAULT 0,
        gemini_valid INTEGER DEFAULT 0,
        gemini_429 INTEGER DEFAULT 0
      )`);

      // 创建已扫描文件表
      await run(`CREATE TABLE IF NOT EXISTS scanned_files (
        file_sha TEXT PRIMARY KEY,
        repo_name TEXT,
        file_path TEXT,
        first_scanned TEXT,
        last_scanned TEXT,
        scan_count INTEGER DEFAULT 1
      )`);

      // 创建已扫描仓库表
      await run(`CREATE TABLE IF NOT EXISTS scanned_repos (
        repo_name TEXT PRIMARY KEY,
        first_scanned TEXT,
        last_scanned TEXT,
        file_count INTEGER DEFAULT 0,
        key_count INTEGER DEFAULT 0
      )`);

      // 创建索引以提升查询性能
      await run(`CREATE INDEX IF NOT EXISTS idx_keys_type ON keys(key_type)`);
      await run(`CREATE INDEX IF NOT EXISTS idx_keys_status ON keys(status)`);
      await run(`CREATE INDEX IF NOT EXISTS idx_keys_found_at ON keys(found_at)`);
      await run(`CREATE INDEX IF NOT EXISTS idx_scanned_files_repo ON scanned_files(repo_name)`);
      
      logger.info('Database tables and indexes created successfully');
    } catch (error) {
      logger.error('Failed to initialize database:', error);
      throw error;
    }
  }

  async saveKey(key: APIKey): Promise<boolean> {
    const run = promisify(this.db.run.bind(this.db));
    const get = promisify(this.db.get.bind(this.db));
    
    try {
      // 检查是否已存在
      const existing = await get(
        "SELECT COUNT(*) as count FROM keys WHERE key_value = ?", 
        [key.keyValue]
      ) as { count: number };
      
      if (existing.count > 0) {
        return false; // 已存在
      }
      
      // 插入新密钥
      await run(
        `INSERT INTO keys (key_value, key_type, status, found_at, last_checked, balance) 
         VALUES (?, ?, ?, ?, ?, ?)`,
        [key.keyValue, key.keyType, key.status, key.foundAt, key.lastChecked, key.balance]
      );
      
      logger.debug(`New key saved: ${key.keyType} - ${key.keyValue.substring(0, 20)}...`);
      return true; // 新增成功
    } catch (error) {
      logger.error('Error saving key:', error);
      return false;
    }
  }

  async getKeys(filters?: KeyFilters): Promise<APIKey[]> {
    const all = promisify(this.db.all.bind(this.db));
    
    let query = "SELECT * FROM keys";
    const params: any[] = [];
    const conditions: string[] = [];
    
    if (filters?.keyType) {
      conditions.push("key_type = ?");
      params.push(filters.keyType);
    }
    
    if (filters?.status) {
      conditions.push("status = ?");
      params.push(filters.status);
    }
    
    if (conditions.length > 0) {
      query += " WHERE " + conditions.join(" AND ");
    }
    
    query += " ORDER BY found_at DESC";
    
    if (filters?.limit) {
      query += " LIMIT ?";
      params.push(filters.limit);
      
      if (filters?.offset) {
        query += " OFFSET ?";
        params.push(filters.offset);
      }
    }
    
    try {
      const rows = await all(query, params) as DatabaseRow[];
      
      return rows.map(row => ({
        id: row.id,
        keyValue: row.key_value,
        keyType: row.key_type as 'openrouter' | 'openai' | 'anthropic' | 'gemini',
        status: row.status,
        foundAt: row.found_at,
        lastChecked: row.last_checked || undefined,
        balance: row.balance || 0
      }));
    } catch (error) {
      logger.error('Error getting keys:', error);
      return [];
    }
  }

  async getKeysGrouped(): Promise<Record<string, APIKey[]>> {
    const keys = await this.getKeys();
    const grouped: Record<string, APIKey[]> = {
      openrouter: [],
      openai: [],
      anthropic: [],
      gemini: []
    };

    keys.forEach(key => {
      const type = key.keyType.toLowerCase();
      if (grouped[type]) {
        grouped[type].push(key);
      }
    });

    return grouped;
  }

  async updateKeyStatus(keyValue: string, status: string, balance?: number): Promise<void> {
    const run = promisify(this.db.run.bind(this.db));
    const now = new Date().toISOString();
    
    try {
      if (balance !== undefined) {
        await run(
          "UPDATE keys SET status = ?, last_checked = ?, balance = ? WHERE key_value = ?",
          [status, now, balance, keyValue]
        );
      } else {
        await run(
          "UPDATE keys SET status = ?, last_checked = ? WHERE key_value = ?",
          [status, now, keyValue]
        );
      }
      
      logger.debug(`Key status updated: ${keyValue.substring(0, 20)}... -> ${status}`);
    } catch (error) {
      logger.error('Error updating key status:', error);
    }
  }

  async getSetting(key: string, defaultValue?: any): Promise<any> {
    const get = promisify(this.db.get.bind(this.db));
    
    try {
      const row = await get("SELECT v FROM settings WHERE k = ?", [key]) as SettingRow | undefined;
      if (!row) return defaultValue;
      return JSON.parse(row.v);
    } catch (error) {
      logger.error(`Error getting setting ${key}:`, error);
      return defaultValue;
    }
  }

  async setSetting(key: string, value: any): Promise<void> {
    const run = promisify(this.db.run.bind(this.db));
    
    try {
      await run(
        "INSERT OR REPLACE INTO settings (k, v) VALUES (?, ?)",
        [key, JSON.stringify(value)]
      );
      
      logger.debug(`Setting updated: ${key}`);
    } catch (error) {
      logger.error(`Error setting ${key}:`, error);
    }
  }

  async getStats(): Promise<any> {
    const all = promisify(this.db.all.bind(this.db));
    
    try {
      // 按类型统计
      const byTypeRows = await all("SELECT key_type, COUNT(*) as count FROM keys GROUP BY key_type") as Array<{key_type: string, count: number}>;
      const byType: Record<string, number> = {};
      byTypeRows.forEach(row => {
        byType[(row.key_type || 'unknown').toLowerCase()] = row.count;
      });
      
      // 按状态统计
      const byStatusRows = await all("SELECT status, COUNT(*) as count FROM keys GROUP BY status") as Array<{status: string, count: number}>;
      const byStatus: Record<string, number> = {};
      byStatusRows.forEach(row => {
        const statusKey = row.status ? row.status.toString() : 'unknown';
        byStatus[statusKey] = row.count;
      });
      
      // 计算总数
      const totalValid = byStatus['200'] || 0;
      const total429 = byStatus['429'] || 0;
      const totalForbidden = byStatus['403'] || 0;
      
      // OpenRouter余额统计
      const balanceRow = await all("SELECT SUM(COALESCE(balance,0)) as total FROM keys WHERE key_type='openrouter'") as Array<{total: number}>;
      const openrouterUsageTotal = balanceRow[0]?.total || 0;
      
      // 趋势数据（最近24小时）
      const trendRows = await all("SELECT bucket, total, gemini_valid, gemini_429 FROM metrics_minutely ORDER BY bucket") as MetricRow[];
      
      const trendTotal: Record<string, number> = {};
      const trendValid: Record<string, number> = {};
      const trend429: Record<string, number> = {};
      
      // 生成最近24小时的时间桶
      const now = new Date();
      for (let i = 24 * 60; i >= 0; i--) {
        const time = new Date(now.getTime() - i * 60000);
        const bucket = time.toISOString().substring(0, 16); // YYYY-MM-DDTHH:MM
        trendTotal[bucket] = 0;
        trendValid[bucket] = 0;
        trend429[bucket] = 0;
      }
      
      // 填充实际数据
      trendRows.forEach(row => {
        if (row.bucket in trendTotal) {
          trendTotal[row.bucket] = row.total;
          trendValid[row.bucket] = row.gemini_valid;
          trend429[row.bucket] = row.gemini_429;
        }
      });
      
      return {
        byType,
        byStatus,
        totalValid,
        total429,
        totalForbidden,
        openrouterUsageTotal,
        trendTotal,
        trendValid,
        trend429
      };
    } catch (error) {
      logger.error('Error getting stats:', error);
      return {
        byType: {},
        byStatus: {},
        totalValid: 0,
        total429: 0,
        totalForbidden: 0,
        openrouterUsageTotal: 0,
        trendTotal: {},
        trendValid: {},
        trend429: {}
      };
    }
  }

  async bumpMetric(deltaTotal = 0, deltaValid = 0, delta429 = 0): Promise<void> {
    const run = promisify(this.db.run.bind(this.db));
    const get = promisify(this.db.get.bind(this.db));
    
    const bucket = new Date().toISOString().substring(0, 16); // YYYY-MM-DDTHH:MM
    
    try {
      const existing = await get("SELECT bucket,total,gemini_valid,gemini_429 FROM metrics_minutely WHERE bucket=?", [bucket]) as MetricRow | undefined;
      
      if (!existing) {
        await run(
          "INSERT INTO metrics_minutely (bucket,total,gemini_valid,gemini_429) VALUES (?,?,?,?)",
          [bucket, Math.max(0, deltaTotal), Math.max(0, deltaValid), Math.max(0, delta429)]
        );
      } else {
        await run(
          "UPDATE metrics_minutely SET total=total+?, gemini_valid=gemini_valid+?, gemini_429=gemini_429+? WHERE bucket=?",
          [Math.max(0, deltaTotal), Math.max(0, deltaValid), Math.max(0, delta429), bucket]
        );
      }
    } catch (error) {
      logger.error('Error bumping metric:', error);
    }
  }

  async isFileAlreadyScanned(sha: string, repoName: string, filePath: string): Promise<[boolean, number]> {
    const get = promisify(this.db.get.bind(this.db));
    const run = promisify(this.db.run.bind(this.db));
    
    try {
      const result = await get("SELECT scan_count FROM scanned_files WHERE file_sha = ?", [sha]) as {scan_count: number} | undefined;
      
      if (result) {
        // 更新扫描记录
        await run(
          "UPDATE scanned_files SET last_scanned = ?, scan_count = scan_count + 1 WHERE file_sha = ?",
          [new Date().toISOString(), sha]
        );
        return [true, result.scan_count];
      }
      
      return [false, 0];
    } catch (error) {
      logger.error('Error checking scanned file:', error);
      return [false, 0];
    }
  }

  async markFileAsScanned(sha: string, repoName: string, filePath: string): Promise<void> {
    const run = promisify(this.db.run.bind(this.db));
    
    try {
      const now = new Date().toISOString();
      await run(
        "INSERT OR REPLACE INTO scanned_files (file_sha, repo_name, file_path, first_scanned, last_scanned, scan_count) VALUES (?, ?, ?, ?, ?, 1)",
        [sha, repoName, filePath, now, now]
      );
    } catch (error) {
      logger.error('Error marking file as scanned:', error);
    }
  }

  async isRepoAlreadyScanned(repoName: string): Promise<[boolean, [number, number]]> {
    const get = promisify(this.db.get.bind(this.db));
    
    try {
      const result = await get("SELECT file_count, key_count FROM scanned_repos WHERE repo_name = ?", [repoName]) as {file_count: number, key_count: number} | undefined;
      
      if (result) {
        return [true, [result.file_count, result.key_count]];
      }
      
      return [false, [0, 0]];
    } catch (error) {
      logger.error('Error checking scanned repo:', error);
      return [false, [0, 0]];
    }
  }

  async markRepoAsScanned(repoName: string, fileCount = 0, keyCount = 0): Promise<void> {
    const run = promisify(this.db.run.bind(this.db));
    
    try {
      const now = new Date().toISOString();
      await run(
        "INSERT OR REPLACE INTO scanned_repos (repo_name, first_scanned, last_scanned, file_count, key_count) VALUES (?, ?, ?, ?, ?)",
        [repoName, now, now, fileCount, keyCount]
      );
    } catch (error) {
      logger.error('Error marking repo as scanned:', error);
    }
  }

  async close(): Promise<void> {
    const close = promisify(this.db.close.bind(this.db));
    
    try {
      await close();
      logger.info('Database connection closed');
    } catch (error) {
      logger.error('Error closing database:', error);
    }
  }
}