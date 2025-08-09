import express from 'express';
import cors from 'cors';
import session from 'express-session';
import path from 'path';
import { Database } from './database';
import { ScannerService } from './services/ScannerService';
import { KeyController } from './controllers/KeyController';
import { logger } from './utils/logger';
import { config, validateConfig } from './config';
import { CONSTANTS } from './config';

class App {
  private app: express.Application;
  private db: Database;
  private scannerService: ScannerService;
  private keyController: KeyController;

  constructor() {
    this.app = express();
    this.db = new Database(config.dbPath);
    this.scannerService = new ScannerService(this.db);
    this.keyController = new KeyController(this.db);
    
    this.initializeMiddleware();
    this.initializeRoutes();
    this.initializeErrorHandling();
  }

  private initializeMiddleware(): void {
    // CORS配置
    this.app.use(cors({
      origin: config.isDevelopment ? true : false,
      credentials: true
    }));

    // 解析JSON和URL编码
    this.app.use(express.json({ limit: '10mb' }));
    this.app.use(express.urlencoded({ extended: true }));

    // Session配置
    this.app.use(session({
      secret: config.sessionSecret,
      resave: false,
      saveUninitialized: false,
      cookie: {
        secure: config.isProduction,
        maxAge: 24 * 60 * 60 * 1000 // 24小时
      }
    }));

    // 静态文件服务
    this.app.use('/css', express.static(path.join(__dirname, '../public/css')));
    this.app.use('/js', express.static(path.join(__dirname, '../public/js')));
    this.app.use('/static', express.static(path.join(__dirname, '../public')));
    
    // 模板引擎
    this.app.set('view engine', 'ejs');
    this.app.set('views', path.join(__dirname, '../views'));
  }

  private initializeRoutes(): void {
    // 主页路由
    this.app.get('/', (req, res) => {
      res.render('index', { 
        title: 'OpenRouter King TypeScript',
        version: '1.1.0'
      });
    });

    // 健康检查
    this.app.get('/health', (req, res) => {
      res.json({
        status: 'healthy',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        memory: process.memoryUsage(),
        version: '1.1.0'
      });
    });

    // API路由
    this.setupApiRoutes();
  }

  private setupApiRoutes(): void {
    // 密钥相关API
    this.app.get('/api/keys', this.keyController.getKeys.bind(this.keyController));
    this.app.get('/api/keys_grouped', this.keyController.getKeysGrouped.bind(this.keyController));
    this.app.get('/api/keys/export/:provider', this.keyController.exportKeys.bind(this.keyController));
    this.app.get('/api/keys/export/:provider/:status', this.keyController.exportKeys.bind(this.keyController));
    this.app.get('/api/keys/copy/:provider', this.keyController.copyKeys.bind(this.keyController));

    // 统计API
    this.app.get('/api/stats', this.keyController.getKeyStats.bind(this.keyController));

    // 扫描器状态API
    this.app.get('/api/scanner/status', async (req, res) => {
      try {
        const status = this.scannerService.getStatus();
        const githubTokens = await this.db.getSetting('github_tokens', []);
        const scanInterval = await this.db.getSetting('scan_interval', config.defaultScanInterval);
        
        res.json({
          ...status,
          github_tokens_configured: githubTokens.length > 0,
          scan_interval: scanInterval
        });
      } catch (error) {
        logger.error('Error getting scanner status:', error);
        res.status(500).json({ error: 'Internal server error' });
      }
    });

    // 配置API
    this.app.get('/api/config', async (req, res) => {
      try {
        const githubTokens = await this.db.getSetting('github_tokens', []);
        const scanQueries = await this.db.getSetting('scan_queries', CONSTANTS.DEFAULT_QUERIES);
        const scanInterval = await this.db.getSetting('scan_interval', config.defaultScanInterval);
        const maxResultsPerQuery = await this.db.getSetting('max_results_per_query', config.defaultMaxResults);
        const preferRecent = await this.db.getSetting('prefer_recent', true);
        const recentDays = await this.db.getSetting('recent_days', 30);

        res.json({
          github_tokens: githubTokens,
          scan_queries: scanQueries,
          scan_interval: scanInterval,
          max_results_per_query: maxResultsPerQuery,
          prefer_recent: preferRecent,
          recent_days: recentDays
        });
      } catch (error) {
        logger.error('Error getting config:', error);
        res.status(500).json({ error: 'Internal server error' });
      }
    });

    this.app.post('/api/config', this.requireAdmin, async (req, res) => {
      try {
        const data = req.body;
        
        // 处理数组字段
        const normalizeList = (value: any): string[] => {
          if (typeof value === 'string') {
            return value.split(/\n+/).map(s => s.trim()).filter(Boolean);
          }
          return Array.isArray(value) ? value.filter(Boolean) : [];
        };

        await this.db.setSetting('github_tokens', normalizeList(data.github_tokens));
        await this.db.setSetting('scan_queries', normalizeList(data.scan_queries));
        
        if (data.scan_interval !== undefined) {
          await this.db.setSetting('scan_interval', parseInt(data.scan_interval));
        }
        if (data.max_results_per_query !== undefined) {
          await this.db.setSetting('max_results_per_query', parseInt(data.max_results_per_query));
        }
        if (data.prefer_recent !== undefined) {
          await this.db.setSetting('prefer_recent', Boolean(data.prefer_recent));
        }
        if (data.recent_days !== undefined) {
          await this.db.setSetting('recent_days', parseInt(data.recent_days));
        }

        res.json({ status: 'success' });
      } catch (error) {
        logger.error('Error saving config:', error);
        res.status(500).json({ error: 'Internal server error' });
      }
    });

    // 管理员API
    this.app.post('/api/admin/login', (req, res) => {
      try {
        const { password } = req.body;
        
        if (password === config.adminPassword) {
          req.session.isAdmin = true;
          req.session.loginTime = new Date().toISOString();
          res.json({ ok: true });
        } else {
          res.status(401).json({ ok: false });
        }
      } catch (error) {
        logger.error('Error in admin login:', error);
        res.status(500).json({ error: 'Internal server error' });
      }
    });

    this.app.post('/api/scanner/trigger', this.requireAdmin, async (req, res) => {
      try {
        await this.scannerService.triggerManualScan();
        res.json({ status: 'scan triggered' });
      } catch (error) {
        logger.error('Error triggering scan:', error);
        res.status(500).json({ error: 'Internal server error' });
      }
    });

    // OpenRouter余额刷新
    this.app.post('/api/refresh-openrouter-balance', this.requireAdmin, async (req, res) => {
      try {
        // 这里可以添加刷新OpenRouter余额的逻辑
        res.json({ success: true, message: 'OpenRouter余额已刷新' });
      } catch (error) {
        logger.error('Error refreshing OpenRouter balance:', error);
        res.status(500).json({ error: 'Internal server error' });
      }
    });
  }

  private requireAdmin = (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!req.session.isAdmin) {
      return res.status(401).json({ status: 'unauthorized' });
    }
    next();
  };

  private initializeErrorHandling(): void {
    // 404处理
    this.app.use((req, res) => {
      res.status(404).json({ error: 'Not found' });
    });

    // 全局错误处理
    this.app.use((error: Error, req: express.Request, res: express.Response, next: express.NextFunction) => {
      logger.error('Unhandled error:', error);
      res.status(500).json({ error: 'Internal server error' });
    });
  }

  async start(): Promise<void> {
    try {
      // 验证配置
      validateConfig();

      // 初始化数据库
      await this.db.init();
      logger.info('Database initialized');

      // 设置默认配置
      await this.ensureDefaultSettings();

      // 启动扫描服务
      await this.scannerService.startScanning();
      logger.info('Scanner service started');

      // 启动HTTP服务器
      const port = config.port;
      this.app.listen(port, config.host, () => {
        logger.info(`🚀 Server running on http://${config.host}:${port}`);
        logger.info(`📊 Dashboard: http://localhost:${port}`);
        logger.info(`🔧 Health check: http://localhost:${port}/health`);
      });

    } catch (error) {
      logger.error('Failed to start application:', error);
      process.exit(1);
    }
  }

  private async ensureDefaultSettings(): Promise<void> {
    const scanQueries = await this.db.getSetting('scan_queries', null);
    if (!scanQueries || scanQueries.length === 0) {
      await this.db.setSetting('scan_queries', CONSTANTS.DEFAULT_QUERIES);
    }

    const scanInterval = await this.db.getSetting('scan_interval', null);
    if (scanInterval === null) {
      await this.db.setSetting('scan_interval', config.defaultScanInterval);
    }

    const maxResults = await this.db.getSetting('max_results_per_query', null);
    if (maxResults === null) {
      await this.db.setSetting('max_results_per_query', config.defaultMaxResults);
    }

    const githubTokens = await this.db.getSetting('github_tokens', null);
    if (!githubTokens) {
      await this.db.setSetting('github_tokens', []);
    }

    const preferRecent = await this.db.getSetting('prefer_recent', null);
    if (preferRecent === null) {
      await this.db.setSetting('prefer_recent', true);
    }

    const recentDays = await this.db.getSetting('recent_days', null);
    if (recentDays === null) {
      await this.db.setSetting('recent_days', 30);
    }
  }

  async shutdown(): Promise<void> {
    logger.info('Shutting down application...');
    
    await this.scannerService.stopScanning();
    await this.db.close();
    
    logger.info('Application shutdown complete');
  }
}

// 启动应用
const app = new App();

// 优雅关闭处理
process.on('SIGTERM', async () => {
  await app.shutdown();
  process.exit(0);
});

process.on('SIGINT', async () => {
  await app.shutdown();
  process.exit(0);
});

// 启动服务器
app.start().catch(error => {
  logger.error('Failed to start application:', error);
  process.exit(1);
});

export default app;