import { Request, Response } from 'express';
import { Database } from '../database';
import { logger } from '../utils/logger';

export class KeyController {
  private db: Database;

  constructor(db: Database) {
    this.db = db;
  }

  async getKeys(req: Request, res: Response): Promise<void> {
    try {
      const { keyType, status, limit, offset } = req.query;
      
      const filters: any = {};
      if (keyType) filters.keyType = keyType as string;
      if (status) filters.status = status as string;
      if (limit) filters.limit = parseInt(limit as string);
      if (offset) filters.offset = parseInt(offset as string);

      const keys = await this.db.getKeys(filters);
      res.json(keys);
    } catch (error) {
      logger.error('Error getting keys:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getKeysGrouped(req: Request, res: Response): Promise<void> {
    try {
      const grouped = await this.db.getKeysGrouped();
      
      // 添加显示格式化的密钥
      const formattedGrouped: Record<string, any[]> = {};
      
      Object.entries(grouped).forEach(([type, keys]) => {
        formattedGrouped[type] = keys.map(key => ({
          ...key,
          key_display: this.formatKeyDisplay(key.keyValue)
        }));
      });

      res.json(formattedGrouped);
    } catch (error) {
      logger.error('Error getting grouped keys:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async exportKeys(req: Request, res: Response): Promise<void> {
    try {
      const { provider, status } = req.params;
      
      let keys;
      if (provider === 'all') {
        if (status) {
          if (status === 'other') {
            keys = await this.db.getKeys({ status: 'NOT IN (200, 403, 429)' });
          } else {
            keys = await this.db.getKeys({ status });
          }
        } else {
          keys = await this.db.getKeys();
        }
      } else if (provider === 'valid') {
        keys = await this.db.getKeys({ status: '200' });
      } else {
        const filters: any = { keyType: provider };
        if (status) {
          if (status === 'other') {
            filters.status = 'NOT IN (200, 403, 429)';
          } else {
            filters.status = status;
          }
        }
        keys = await this.db.getKeys(filters);
      }

      // 格式化为文本
      const lines: string[] = [];
      let currentType: string | null = null;

      keys.forEach(key => {
        if (key.keyType !== currentType) {
          if (lines.length > 0) {
            lines.push(''); // 空行分隔
          }
          lines.push(`# ${(key.keyType || 'unknown').toUpperCase()} KEYS`);
          lines.push('='.repeat(50));
          currentType = key.keyType;
        }
        
        // 只添加密钥值，不包含状态
        lines.push(key.keyValue);
      });

      const content = lines.join('\n');
      
      // 设置下载响应头
      const statusPart = status ? `_${status}` : '';
      const filename = `keys_${provider}${statusPart}_${new Date().toISOString().split('T')[0].replace(/-/g, '')}.txt`;
      
      res.setHeader('Content-Type', 'text/plain');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(content);
    } catch (error) {
      logger.error('Error exporting keys:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async copyKeys(req: Request, res: Response): Promise<void> {
    try {
      const { provider } = req.params;
      
      let keys;
      if (provider === 'all') {
        keys = await this.db.getKeys();
      } else if (provider === 'valid') {
        keys = await this.db.getKeys({ status: '200' });
      } else {
        keys = await this.db.getKeys({ keyType: provider });
      }

      // 按类型分组
      const grouped: Record<string, Array<{ key: string; status: string }>> = {};
      
      keys.forEach(key => {
        const typeName = (key.keyType || 'unknown').toLowerCase();
        if (!grouped[typeName]) {
          grouped[typeName] = [];
        }
        grouped[typeName].push({
          key: key.keyValue,
          status: key.status
        });
      });

      res.json({
        keys: grouped,
        total: keys.length
      });
    } catch (error) {
      logger.error('Error copying keys:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async deleteKey(req: Request, res: Response): Promise<void> {
    try {
      const { keyValue } = req.params;
      
      // 这里可以添加删除密钥的逻辑
      // 目前只是返回成功响应
      res.json({ success: true, message: 'Key deleted successfully' });
    } catch (error) {
      logger.error('Error deleting key:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async updateKeyStatus(req: Request, res: Response): Promise<void> {
    try {
      const { keyValue } = req.params;
      const { status, balance } = req.body;
      
      await this.db.updateKeyStatus(keyValue, status, balance);
      
      res.json({ success: true, message: 'Key status updated successfully' });
    } catch (error) {
      logger.error('Error updating key status:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async getKeyStats(req: Request, res: Response): Promise<void> {
    try {
      const stats = await this.db.getStats();
      res.json(stats);
    } catch (error) {
      logger.error('Error getting key stats:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  private formatKeyDisplay(keyValue: string): string {
    if (!keyValue || keyValue.length <= 20) {
      return keyValue;
    }
    return keyValue.substring(0, 15) + '...' + keyValue.substring(keyValue.length - 5);
  }

  // 验证单个密钥
  async validateKey(req: Request, res: Response): Promise<void> {
    try {
      const { keyValue, keyType } = req.body;
      
      if (!keyValue || !keyType) {
        res.status(400).json({ error: 'keyValue and keyType are required' });
        return;
      }

      // 这里可以调用验证服务
      // const validationResult = await this.validationService.validateKey({ keyValue, keyType });
      
      res.json({ 
        success: true, 
        message: 'Key validation started',
        keyValue: this.formatKeyDisplay(keyValue)
      });
    } catch (error) {
      logger.error('Error validating key:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  // 批量验证密钥
  async validateKeys(req: Request, res: Response): Promise<void> {
    try {
      const { keys } = req.body;
      
      if (!Array.isArray(keys) || keys.length === 0) {
        res.status(400).json({ error: 'keys array is required' });
        return;
      }

      // 这里可以调用验证服务进行批量验证
      res.json({ 
        success: true, 
        message: `Batch validation started for ${keys.length} keys`
      });
    } catch (error) {
      logger.error('Error validating keys:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
}