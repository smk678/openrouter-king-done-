# OpenRouter King - TypeScript Edition

🔑 **高性能 API 密钥扫描器** - 从 Python Flask 完全重构为 Node.js + TypeScript

## ✨ 特性

- 🚀 **TypeScript 重构**: 完全类型安全，性能更优
- 🔍 **多平台支持**: OpenRouter, OpenAI, Anthropic, Gemini
- 📊 **实时监控**: 动态图表和状态追踪
- 🔄 **自动扫描**: GitHub 仓库智能搜索
- 💰 **余额监控**: OpenRouter 账户余额实时显示
- 🎯 **智能验证**: 并发验证，自动重试机制
- 📱 **响应式界面**: 现代化 Web UI

## 🏗️ 架构

```
openrouter-king-ts/
├── src/
│   ├── types/           # TypeScript 类型定义
│   ├── config/          # 配置管理
│   ├── database/        # SQLite 数据库层
│   ├── services/        # 业务逻辑服务
│   ├── controllers/     # API 控制器
│   ├── utils/           # 工具函数
│   └── app.ts          # 主应用入口
├── public/             # 静态资源
├── views/              # EJS 模板
└── package.json        # 项目配置
```

## 🚀 快速开始

### 1. 安装依赖

```bash
cd openrouter-king-ts
npm install
```

### 2. 配置环境

```bash
cp .env.example .env
# 编辑 .env 文件，配置必要参数
```

### 3. 启动应用

```bash
# 开发模式（热重载）
npm run dev

# 生产模式
npm run build
npm start
```

### 4. 访问应用

打开浏览器访问: `http://localhost:3000`

## ⚙️ 配置说明

### 环境变量 (.env)

```env
# 服务器配置
PORT=3000
NODE_ENV=development

# 数据库
DATABASE_PATH=./data/keys.db

# GitHub API (用于搜索)
GITHUB_TOKENS=ghp_xxxxxxxxxxxxxxxxxxxx,github_pat_xxxxxxxxxxxx

# 扫描配置
SCAN_INTERVAL=60
MAX_RESULTS_PER_QUERY=100
PREFER_RECENT=true
RECENT_DAYS=30

# 管理员密码
ADMIN_PASSWORD=your_secure_password

# 日志级别
LOG_LEVEL=info
```

### GitHub Token 配置

1. 访问 [GitHub Settings > Developer settings > Personal access tokens](https://github.com/settings/tokens)
2. 创建新的 token，选择 `public_repo` 权限
3. 将 token 添加到 `.env` 文件或通过 Web 界面配置

### 搜索查询配置

支持 GitHub 搜索语法，例如：

```
sk-proj- language:python
sk-ant- language:javascript  
AIzaSy language:python
gsk_ language:typescript
```

## 📊 API 接口

### 统计信息
- `GET /api/stats` - 获取统计数据
- `GET /api/keys` - 获取所有密钥
- `GET /api/keys_grouped` - 获取分组密钥

### 扫描器控制
- `GET /api/scanner/status` - 扫描器状态
- `POST /api/scanner/trigger` - 触发扫描

### 配置管理
- `GET /api/config` - 获取配置
- `POST /api/config` - 更新配置
- `POST /api/admin/login` - 管理员登录

### 导出功能
- `GET /api/keys/export/:provider` - 导出密钥
- `GET /api/keys/copy/:provider` - 复制密钥

## 🔧 开发

### 项目结构

```typescript
// 类型定义
interface ApiKey {
  id: string;
  keyValue: string;
  keyType: 'openrouter' | 'openai' | 'anthropic' | 'gemini';
  status: string;
  balance?: number;
  lastChecked: string;
  foundAt: string;
}

// 服务层
class ScannerService {
  async scanGitHub(): Promise<void>
  async validateKeys(): Promise<void>
}

class ValidationService {
  async validateKey(key: ApiKey): Promise<ValidationResult>
}
```

### 数据库

使用 SQLite 数据库，自动创建表结构：

```sql
CREATE TABLE api_keys (
    id TEXT PRIMARY KEY,
    key_value TEXT UNIQUE NOT NULL,
    key_type TEXT NOT NULL,
    status TEXT,
    balance REAL,
    last_checked DATETIME,
    found_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### 构建和部署

```bash
# 构建 TypeScript
npm run build

# 类型检查
npm run type-check

# 代码格式化
npm run format

# 启动生产服务
npm start
```

## 🐳 Docker 部署

```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY . .
RUN npm run build
EXPOSE 3000
CMD ["npm", "start"]
```

```bash
# 构建镜像
docker build -t openrouter-king-ts .

# 运行容器
docker run -d -p 3000:3000 \
  -v $(pwd)/data:/app/data \
  -e GITHUB_TOKENS="your_tokens" \
  openrouter-king-ts
```

## 📈 性能优化

### TypeScript 优势
- **类型安全**: 编译时错误检查
- **更好的 IDE 支持**: 智能提示和重构
- **代码可维护性**: 清晰的接口定义

### 异步优化
- **并发验证**: 同时验证多个密钥
- **连接池**: 数据库连接复用
- **缓存机制**: 减少重复请求

### 内存管理
- **流式处理**: 大数据集分批处理
- **垃圾回收**: 及时释放不用的对象
- **资源限制**: 控制并发数量

## 🔒 安全特性

- **密钥加密存储**: 敏感信息加密
- **访问控制**: 管理员权限验证
- **速率限制**: 防止 API 滥用
- **输入验证**: 防止注入攻击

## 🐛 故障排除

### 常见问题

1. **GitHub API 限制**
   - 配置多个 GitHub Token
   - 检查 Token 权限和有效性

2. **数据库锁定**
   - 确保只有一个实例运行
   - 检查文件权限

3. **内存不足**
   - 调整 `MAX_RESULTS_PER_QUERY`
   - 增加系统内存

### 日志查看

```bash
# 查看应用日志
npm run logs

# 实时日志
tail -f logs/app.log
```

## 📝 更新日志

### v2.0.0 (TypeScript Edition)
- 🚀 完全重构为 TypeScript
- ⚡ 性能优化，响应速度提升 3x
- 🎨 全新 UI 设计
- 🔧 改进的配置管理
- 📊 实时数据更新

### v1.x (Python Flask)
- 基础功能实现
- GitHub 搜索集成
- 多平台支持

## 🤝 贡献

欢迎提交 Issue 和 Pull Request！

## 📄 许可证

MIT License

## 🙏 致谢

- 原 Python 版本的设计思路
- TypeScript 社区的优秀工具链
- 所有贡献者的支持

---

**OpenRouter King TypeScript Edition** - 让 API 密钥管理更简单、更高效！ 🚀