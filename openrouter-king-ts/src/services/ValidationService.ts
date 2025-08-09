import axios from 'axios';
import { ValidationResult } from '../types';
import { logger } from '../utils/logger';
import { config } from '../config';

export class ValidationService {
  async validateKey(key: { keyValue: string; keyType: string }): Promise<ValidationResult> {
    const result: ValidationResult = {
      keyValue: key.keyValue,
      keyType: key.keyType,
      statusCode: -1,
      isValid: false
    };

    try {
      switch (key.keyType.toLowerCase()) {
        case 'openrouter':
          result.statusCode = await this.validateOpenRouterKey(key.keyValue);
          break;
        case 'openai':
          result.statusCode = await this.validateOpenAIKey(key.keyValue);
          break;
        case 'anthropic':
          result.statusCode = await this.validateAnthropicKey(key.keyValue);
          break;
        case 'gemini':
          result.statusCode = await this.validateGeminiKey(key.keyValue);
          break;
        default:
          result.statusCode = -1;
      }

      result.isValid = result.statusCode === 200;

      // 如果是OpenRouter且有效，获取余额
      if (result.isValid && key.keyType.toLowerCase() === 'openrouter') {
        result.balance = await this.getOpenRouterBalance(key.keyValue);
      }

    } catch (error) {
      logger.error(`Validation error for ${key.keyType} key:`, error);
      result.statusCode = -1;
    }

    return result;
  }

  private async validateOpenRouterKey(keyValue: string): Promise<number> {
    try {
      const response = await axios.post(
        `${config.openrouterApiUrl}/chat/completions`,
        {
          model: 'google/gemma-2-9b-it:free',
          messages: [{ role: 'user', content: 'test' }],
          max_tokens: 1
        },
        {
          headers: {
            'Authorization': `Bearer ${keyValue}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': 'https://github.com',
            'X-Title': 'Key Validation Test'
          },
          timeout: 15000
        }
      );
      
      return response.status;
    } catch (error: any) {
      if (error.response) {
        return error.response.status;
      }
      logger.debug(`OpenRouter validation network error: ${error.message}`);
      return -1;
    }
  }

  private async validateOpenAIKey(keyValue: string): Promise<number> {
    try {
      const response = await axios.post(
        `${config.openaiApiUrl}/chat/completions`,
        {
          model: 'gpt-4o-mini',
          messages: [{ role: 'user', content: 'hi' }],
          max_tokens: 1
        },
        {
          headers: {
            'Authorization': `Bearer ${keyValue}`,
            'Content-Type': 'application/json'
          },
          timeout: 15000
        }
      );
      
      return response.status;
    } catch (error: any) {
      if (error.response) {
        return error.response.status;
      }
      logger.debug(`OpenAI validation network error: ${error.message}`);
      return -1;
    }
  }

  private async validateAnthropicKey(keyValue: string): Promise<number> {
    try {
      const response = await axios.post(
        `${config.anthropicApiUrl}/messages`,
        {
          model: 'claude-3-5-haiku-20241022',
          max_tokens: 1,
          messages: [{ role: 'user', content: 'hi' }]
        },
        {
          headers: {
            'x-api-key': keyValue,
            'anthropic-version': '2023-06-01',
            'content-type': 'application/json'
          },
          timeout: 15000
        }
      );
      
      // 检查响应内容
      if (response.status === 200) {
        try {
          const data = response.data;
          if (data.content && data.content.length > 0) {
            return 200;
          } else {
            return 403;
          }
        } catch {
          return 403;
        }
      }
      
      return response.status;
    } catch (error: any) {
      if (error.response) {
        return error.response.status;
      }
      logger.debug(`Anthropic validation network error: ${error.message}`);
      return -1;
    }
  }

  private async validateGeminiKey(keyValue: string): Promise<number> {
    try {
      const response = await axios.post(
        `${config.geminiApiUrl}/models/gemini-1.5-flash:generateContent?key=${keyValue}`,
        {
          contents: [{
            parts: [{ text: 'test' }]
          }],
          generationConfig: {
            maxOutputTokens: 1,
            temperature: 0
          }
        },
        {
          headers: {
            'Content-Type': 'application/json'
          },
          timeout: 15000
        }
      );
      
      if (response.status === 200 && response.data.candidates) {
        return 200;
      }
      
      return 403;
    } catch (error: any) {
      if (error.response) {
        return error.response.status;
      }
      logger.debug(`Gemini validation network error: ${error.message}`);
      return -1;
    }
  }

  private async getOpenRouterBalance(keyValue: string): Promise<number> {
    try {
      const response = await axios.get(
        `${config.openrouterApiUrl}/key`,
        {
          headers: {
            'Authorization': `Bearer ${keyValue}`,
            'Accept': 'application/json'
          },
          timeout: 12000
        }
      );

      if (response.status === 200 && response.data.data) {
        const { limit, usage } = response.data.data;
        
        logger.debug(`OpenRouter API response: limit=${limit}, usage=${usage}`);
        
        if (limit === null) {
          // 无限额度，返回负的使用量来表示
          return -Math.abs(usage || 0);
        } else if (limit > 0) {
          // 有限额度，返回剩余额度
          return Math.max(0, limit - (usage || 0));
        }
      }
      
      return 0;
    } catch (error: any) {
      logger.debug(`OpenRouter balance query failed: ${error.message}`);
      return 0;
    }
  }

  // 批量验证密钥
  async validateKeys(keys: Array<{ keyValue: string; keyType: string }>): Promise<ValidationResult[]> {
    const results: ValidationResult[] = [];
    
    // 使用Promise.allSettled来并发验证，但限制并发数量
    const batchSize = 3; // 限制并发数量避免被限流
    
    for (let i = 0; i < keys.length; i += batchSize) {
      const batch = keys.slice(i, i + batchSize);
      const batchPromises = batch.map(key => this.validateKey(key));
      
      const batchResults = await Promise.allSettled(batchPromises);
      
      batchResults.forEach((result, index) => {
        if (result.status === 'fulfilled') {
          results.push(result.value);
        } else {
          logger.error(`Validation failed for key ${batch[index].keyValue}:`, result.reason);
          results.push({
            keyValue: batch[index].keyValue,
            keyType: batch[index].keyType,
            statusCode: -1,
            isValid: false
          });
        }
      });
      
      // 批次间延迟，避免过于频繁的请求
      if (i + batchSize < keys.length) {
        await this.sleep(2000); // 2秒延迟
      }
    }
    
    return results;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // 获取验证统计信息
  getValidationStats(): {
    supportedProviders: string[];
    validationEndpoints: Record<string, string>;
  } {
    return {
      supportedProviders: ['openrouter', 'openai', 'anthropic', 'gemini'],
      validationEndpoints: {
        openrouter: `${config.openrouterApiUrl}/chat/completions`,
        openai: `${config.openaiApiUrl}/chat/completions`,
        anthropic: `${config.anthropicApiUrl}/messages`,
        gemini: `${config.geminiApiUrl}/models/gemini-1.5-flash:generateContent`
      }
    };
  }
}