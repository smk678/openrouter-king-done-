import axios from 'axios';
import { Database } from '../database';
import { APIKey, GitHubSearchResult, ScannerStatus, GitHubItem, ProviderPatterns } from '../types';
import { TokenRotator } from './TokenRotator';
import { ValidationService } from './ValidationService';
import { logger } from '../utils/logger';
import { config } from '../config';
import { CONSTANTS } from '../config';

export class ScannerService {
  private db: Database;
  private tokenRotator: TokenRotator;
  private validationService: ValidationService;
  private status: ScannerStatus;
  private isRunning = false;
  private scanInterval?: NodeJS.Timeout;
  private scannedShas = new Set<string>();

  // 提供商密钥匹配模式
  private readonly providerPatterns: ProviderPatterns = {
    // OpenRouter - 支持新旧格式，更宽泛的匹配
    openrouter: /(sk-or-v1-[A-Za-z0-9\-_]{20,100}|sk-or-[A-Za-z0-9\-_]{20,80})/g,
    // OpenAI - 更精确的匹配，避免误判
    openai: /(sk-proj-[A-Za-z0-9\-_]{20,100}|sk-[A-Za-z0-9]{48,60})/g,
    // Anthropic - 保持原有模式
    anthropic: /(sk-ant-[A-Za-z0-9\-_]{20,80})/g,
    // Gemini - 更严格的长度要求，减少误判
    gemini: /(AIza[0-9A-Za-z\-_]{35,80})/g
  };

  constructor(db: Database) {
    this.db = db;
    this.tokenRotator = new TokenRotator([]);
    this.validationService = new ValidationService();
    this.status = {
      isRunning: false,
      scannedCount: 0,
      keysFoundSession: 0,
      errors: []
    };
  }

  async startScanning(): Promise<void> {
    if (this.isRunning) {
      logger.warn('Scanner is already running');
      return;
    }

    this.isRunning = true;
    this.status.isRunning = true;
    
    logger.info('🎪 Scanner started');
    
    // 获取配置
    const tokens = await this.db.getSetting('github_tokens', []);
    const queries = await this.db.getSetting('scan_queries', CONSTANTS.DEFAULT_QUERIES);
    const interval = await this.db.getSetting('scan_interval', config.defaultScanInterval) * 1000;
    
    this.tokenRotator.updateTokens(tokens);
    
    // 立即执行一次扫描
    await this.performScan(queries);
    
    // 设置定时扫描
    this.scanInterval = setInterval(async () => {
      await this.performScan(queries);
    }, interval);
  }

  async stopScanning(): Promise<void> {
    this.isRunning = false;
    this.status.isRunning = false;
    
    if (this.scanInterval) {
      clearInterval(this.scanInterval);
      this.scanInterval = undefined;
    }
    
    logger.info('🛑 Scanner stopped');
  }

  private async performScan(queries: string[]): Promise<void> {
    this.status.lastScanStart = new Date().toISOString();
    this.status.scannedCount = 0;
    this.status.keysFoundSession = 0;
    this.status.errors = [];
    
    logger.info(`🚀 Starting scan cycle with ${queries.length} queries`);
    
    // 每个周期清空临时SHA缓存（但保持持久化记录）
    this.scannedShas.clear();
    
    for (const query of queries) {
      if (!this.isRunning) break;
      
      this.status.currentQuery = query;
      
      try {
        await this.scanWithQuery(query);
        
        // 查询间延迟
        await this.sleep(5000 + Math.random() * 3000);
      } catch (error: any) {
        const errorMsg = `Query error: ${error.message}`;
        logger.error(`Error scanning query "${query}":`, error);
        this.status.errors.push(errorMsg);
        
        // 保持错误列表在合理大小
        if (this.status.errors.length > 10) {
          this.status.errors = this.status.errors.slice(-10);
        }
      }
    }
    
    this.status.lastScanEnd = new Date().toISOString();
    this.status.currentQuery = '';
    
    logger.info(`🏁 Scan cycle complete: ${this.status.scannedCount} scanned, ${this.status.keysFoundSession} keys found`);
  }

  private async scanWithQuery(query: string): Promise<void> {
    const maxResults = await this.db.getSetting('max_results_per_query', config.defaultMaxResults);
    
    // 添加多样化搜索策略
    const enhancedQuery = this.enhanceQuery(query);
    const searchResult = await this.searchGitHub(enhancedQuery, maxResults);
    
    if (!searchResult || !searchResult.items.length) {
      logger.info(`📭 No items found for query: ${query}`);
      return;
    }
    
    logger.info(`🔍 Found ${searchResult.items.length} items for query: ${query}`);
    
    // 仓库级别去重 - 按仓库分组处理
    const reposInQuery = this.groupItemsByRepo(searchResult.items);
    logger.info(`🏢 Found ${Object.keys(reposInQuery).length} unique repositories in this query`);
    
    let queryScanned = 0;
    let queryKeys = 0;
    let querySkipped = 0;
    
    // 处理每个仓库
    for (const [repoName, repoItems] of Object.entries(reposInQuery)) {
      if (!this.isRunning) break;
      
      // 检查仓库是否已经扫描过
      const [repoAlreadyScanned, [fileCount, keyCount]] = await this.db.isRepoAlreadyScanned(repoName);
      if (repoAlreadyScanned) {
        logger.info(`⏭️ Skipping already scanned repo: ${repoName} (${fileCount} files, ${keyCount} keys)`);
        querySkipped += repoItems.length;
        continue;
      }
      
      logger.info(`🔍 Scanning new repo: ${repoName} (${repoItems.length} files)`);
      let repoFileCount = 0;
      let repoKeyCount = 0;
      
      // 处理仓库中的每个文件
      for (const item of repoItems) {
        if (!this.isRunning) break;
        
        // 跳过检查
        const [shouldSkip, skipReason] = this.shouldSkipItem(item);
        if (shouldSkip) {
          querySkipped++;
          continue;
        }
        
        // 添加到已扫描SHA（临时缓存）
        const sha = item.sha;
        const filePath = item.path;
        this.scannedShas.add(sha);
        
        // 标记文件为已扫描（持久化）
        await this.db.markFileAsScanned(sha, repoName, filePath);
        
        // 获取文件内容
        const content = await this.fetchFileContent(repoName, filePath);
        if (!content) continue;
        
        // 更新计数器
        queryScanned++;
        this.status.scannedCount++;
        repoFileCount++;
        
        // 提取和过滤密钥
        const keys = this.extractAndFilterKeys(content);
        if (keys.length === 0) continue;
        
        logger.info(`🔑 Found ${keys.length} keys in ${repoName}/${filePath}`);
        
        let newKeysCount = 0;
        for (const key of keys) {
          // 保存到数据库，检查是否为新key
          const isNew = await this.db.saveKey(key);
          
          if (isNew) {
            newKeysCount++;
            repoKeyCount++;
            
            // 异步验证密钥
            this.validationService.validateKey(key).then(result => {
              this.db.updateKeyStatus(key.keyValue, result.statusCode.toString(), result.balance);
              
              if (result.isValid) {
                queryKeys++;
                this.status.keysFoundSession++;
                logger.info(`✅ Valid ${key.keyType}: ${key.keyValue.substring(0, 20)}...`);
              } else if (result.statusCode === 429) {
                logger.warn(`⚠️ Rate limited ${key.keyType}: ${key.keyValue.substring(0, 20)}...`);
              } else {
                logger.info(`❌ Invalid ${key.keyType}: ${key.keyValue.substring(0, 20)}...`);
              }
            }).catch(error => {
              logger.error(`Validation error for key ${key.keyValue}:`, error);
            });
          }
        }
        
        if (newKeysCount > 0) {
          logger.info(`💾 Saved ${newKeysCount} NEW keys (out of ${keys.length} found)`);
        } else {
          logger.debug(`🔄 All ${keys.length} keys were duplicates`);
        }
        
        // 平衡的延迟控制
        await this.sleep(1500 + Math.random() * 1500);
      }
      
      // 标记仓库为已扫描
      await this.db.markRepoAsScanned(repoName, repoFileCount, repoKeyCount);
      logger.info(`✅ Repo ${repoName} complete: ${repoFileCount} files, ${repoKeyCount} new keys`);
    }
    
    logger.info(`✅ Query complete: scanned=${queryScanned}, keys=${queryKeys}, skipped=${querySkipped}`);
  }

  private enhanceQuery(query: string): string {
    // 随机排序
    const sortOptions = ['indexed', 'updated', 'created'];
    const randomSort = sortOptions[Math.floor(Math.random() * sortOptions.length)];
    
    // 随机时间范围（720天内，即2年内的仓库）
    const now = new Date();
    const days720Ago = new Date(now.getTime() - 720 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const days365Ago = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const days180Ago = new Date(now.getTime() - 180 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    
    const timeFilters = [
      '',  // 无时间限制
      `pushed:>${days720Ago}`,    // 2年内推送
      `created:>${days720Ago}`,   // 2年内创建
      `updated:>${days365Ago}`,   // 1年内更新
      `pushed:>${days180Ago}`,    // 6个月内推送
    ];
    const timeFilter = timeFilters[Math.floor(Math.random() * timeFilters.length)];
    
    // 构建最终查询
    if (timeFilter) {
      return `${query} sort:${randomSort} ${timeFilter}`;
    } else {
      return `${query} sort:${randomSort}`;
    }
  }

  private groupItemsByRepo(items: GitHubItem[]): Record<string, GitHubItem[]> {
    const repos: Record<string, GitHubItem[]> = {};
    
    items.forEach(item => {
      const repoName = item.repository.fullName;
      if (!repos[repoName]) {
        repos[repoName] = [];
      }
      repos[repoName].push(item);
    });
    
    return repos;
  }

  private shouldSkipItem(item: GitHubItem): [boolean, string] {
    const sha = item.sha;
    const filePath = item.path;
    
    // 1. 临时SHA缓存检查（单个扫描周期内）
    if (this.scannedShas.has(sha)) {
      return [true, "cycle_duplicate"];
    }
    
    // 2. 文档过滤
    const pathLower = filePath.toLowerCase();
    if (CONSTANTS.BLACKLIST.some(token => pathLower.includes(token))) {
      return [true, "doc_filter"];
    }
    
    // 3. 仓库年龄过滤
    const repoPushedAt = item.repository.pushedAt;
    if (repoPushedAt) {
      try {
        const repoDate = new Date(repoPushedAt);
        const twoYearsAgo = new Date(Date.now() - 730 * 24 * 60 * 60 * 1000);
        if (repoDate < twoYearsAgo) {
          return [true, "age_filter"];
        }
      } catch {
        // 忽略日期解析错误
      }
    }
    
    return [false, ""];
  }

  private extractAndFilterKeys(content: string): APIKey[] {
    const rawKeys: Array<[string, string]> = [];
    const now = new Date().toISOString();
    
    // 提取所有匹配的密钥
    for (const [provider, pattern] of Object.entries(this.providerPatterns)) {
      const matches = content.match(pattern);
      if (matches) {
        matches.forEach(match => {
          rawKeys.push([provider, match]);
        });
      }
    }
    
    // 过滤和验证密钥
    const filteredKeys: APIKey[] = [];
    
    for (const [provider, key] of rawKeys) {
      // 长度检查
      if (key.length < 20) continue;
      
      // 上下文过滤 - 检查是否为占位符
      if (this.isPlaceholderKey(key, content)) continue;
      
      filteredKeys.push({
        id: 0, // 将由数据库自动分配
        keyValue: key,
        keyType: provider as 'openrouter' | 'openai' | 'anthropic' | 'gemini',
        status: 'pending',
        foundAt: now,
        balance: 0
      });
    }
    
    return filteredKeys;
  }

  private isPlaceholderKey(key: string, context: string): boolean {
    const keyIndex = context.indexOf(key);
    if (keyIndex === -1) return false;
    
    const snippet = context.substring(keyIndex, keyIndex + 50).toLowerCase();
    
    return CONSTANTS.PLACEHOLDER_INDICATORS.some(indicator => 
      snippet.includes(indicator)
    );
  }

  private async searchGitHub(query: string, maxResults: number): Promise<GitHubSearchResult | null> {
    const token = this.tokenRotator.getNextToken();
    if (!token) {
      logger.error('No GitHub tokens available');
      return null;
    }
    
    try {
      // 随机起始页，避免总是从第1页开始
      const startPage = Math.floor(Math.random() * 10) + 1;
      const pagesToScan = Math.min(5, Math.ceil(maxResults / 100));
      
      const allItems: GitHubItem[] = [];
      
      for (let page = startPage; page < startPage + pagesToScan; page++) {
        const response = await axios.get(`${config.githubApiUrl}/search/code`, {
          params: {
            q: query,
            per_page: 100,
            page: page
          },
          headers: {
            'Accept': 'application/vnd.github.v3+json',
            'Authorization': `token ${token}`,
            'User-Agent': 'OpenRouter-King-Scanner'
          },
          timeout: 30000
        });
        
        if (response.status === 200) {
          const items = response.data.items || [];
          allItems.push(...items);
          
          logger.info(`🔍 Page ${page}: [${query.substring(0, 30)}...] +${items.length} items (total: ${allItems.length})`);
          
          // 如果这页没有满100个结果，说明没有更多页了
          if (items.length < 100) {
            break;
          }
        }
        
        // 页面间延迟
        if (page < startPage + pagesToScan - 1) {
          await this.sleep(1000 + Math.random() * 1000);
        }
      }
      
      return {
        items: allItems,
        totalCount: allItems.length
      };
      
    } catch (error: any) {
      if (error.response?.status === 403 || error.response?.status === 429) {
        this.tokenRotator.markTokenRateLimited(token);
        logger.warn(`Token rate limited: ${token.substring(0, 10)}...`);
      }
      
      logger.error(`GitHub search error for query "${query}":`, error.message);
      return null;
    }
  }

  private async fetchFileContent(repo: string, path: string): Promise<string | null> {
    const branches = ['main', 'master'];
    
    for (const branch of branches) {
      try {
        const url = `${config.githubRawUrl}/${repo}/${branch}/${path}`;
        const response = await axios.get(url, { timeout: 10000 });
        
        if (response.status === 200) {
          return response.data;
        }
      } catch (error) {
        // 尝试下一个分支
        continue;
      }
    }
    
    return null;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  getStatus(): ScannerStatus {
    return { ...this.status };
  }

  // 手动触发扫描
  async triggerManualScan(): Promise<void> {
    if (this.isRunning) {
      logger.info('🔄 Manual scan requested, will start after current cycle');
      return;
    }
    
    logger.info('🔄 Manual scan triggered');
    const queries = await this.db.getSetting('scan_queries', CONSTANTS.DEFAULT_QUERIES);
    await this.performScan(queries);
  }

  // 获取扫描统计信息
  async getScanStats(): Promise<{
    totalScannedFiles: number;
    totalScannedRepos: number;
    tokenStatus: any;
  }> {
    // 这里可以添加更多统计信息的查询
    return {
      totalScannedFiles: 0, // 可以从数据库查询
      totalScannedRepos: 0, // 可以从数据库查询
      tokenStatus: this.tokenRotator.getStatus()
    };
  }
}