# OpenRouter King TypeScript Edition - 部署指南

## 🚀 快速部署

### 方法一：直接运行

```bash
# 1. 进入项目目录
cd openrouter-king-ts

# 2. 安装依赖
npm install

# 3. 配置环境变量
cp .env.example .env
# 编辑 .env 文件，配置必要参数

# 4. 构建项目
npm run build

# 5. 启动应用
npm start
```

### 方法二：使用启动脚本

**Linux/macOS:**
```bash
chmod +x start.sh
./start.sh
```

**Windows:**
```cmd
start.bat
```

### 方法三：Docker 部署

```bash
# 构建镜像
docker build -t openrouter-king-ts .

# 运行容器
docker run -d -p 3000:3000 \
  -v $(pwd)/data:/app/data \
  -v $(pwd)/.env:/app/.env:ro \
  openrouter-king-ts
```

### 方法四：Docker Compose

```bash
# 启动所有服务
docker-compose up -d

# 查看日志
docker-compose logs -f
```

## ⚙️ 环境配置

### 必需配置

```env
# GitHub API Token (必需)
GITHUB_TOKENS=ghp_xxxxxxxxxxxxxxxxxxxx,github_pat_xxxxxxxxxxxx

# 管理员密码 (必需)
ADMIN_PASSWORD=your_secure_password
```

### 可选配置

```env
# 服务器配置
PORT=3000
HOST=0.0.0.0
NODE_ENV=production

# 数据库路径
DATABASE_PATH=./data/keys.db

# 扫描配置
SCAN_INTERVAL=60
MAX_RESULTS_PER_QUERY=100
PREFER_RECENT=true
RECENT_DAYS=30

# 日志级别
LOG_LEVEL=info
```

## 🔧 生产环境部署

### 使用 PM2

```bash
# 安装 PM2
npm install -g pm2

# 启动应用
pm2 start ecosystem.config.js --env production

# 查看状态
pm2 status

# 查看日志
pm2 logs openrouter-king-ts
```

### 使用 Systemd (Linux)

创建服务文件 `/etc/systemd/system/openrouter-king-ts.service`:

```ini
[Unit]
Description=OpenRouter King TypeScript Edition
After=network.target

[Service]
Type=simple
User=node
WorkingDirectory=/opt/openrouter-king-ts
ExecStart=/usr/bin/node dist/app.js
Restart=always
RestartSec=10
Environment=NODE_ENV=production
Environment=PORT=3000

[Install]
WantedBy=multi-user.target
```

启动服务：
```bash
sudo systemctl enable openrouter-king-ts
sudo systemctl start openrouter-king-ts
sudo systemctl status openrouter-king-ts
```

## 🌐 反向代理配置

### Nginx 配置

```nginx
server {
    listen 80;
    server_name your-domain.com;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
```

### Apache 配置

```apache
<VirtualHost *:80>
    ServerName your-domain.com
    
    ProxyPreserveHost On
    ProxyRequests Off
    ProxyPass / http://localhost:3000/
    ProxyPassReverse / http://localhost:3000/
</VirtualHost>
```

## 📊 监控和日志

### 健康检查

```bash
# 检查应用状态
curl http://localhost:3000/health

# 检查API状态
curl http://localhost:3000/api/stats
```

### 日志管理

```bash
# 查看应用日志
tail -f logs/app.log

# 查看错误日志
tail -f logs/error.log

# 使用 PM2 查看日志
pm2 logs openrouter-king-ts
```

## 🔒 安全配置

### 防火墙设置

```bash
# Ubuntu/Debian
sudo ufw allow 3000/tcp
sudo ufw enable

# CentOS/RHEL
sudo firewall-cmd --permanent --add-port=3000/tcp
sudo firewall-cmd --reload
```

### SSL/TLS 配置

使用 Let's Encrypt:

```bash
# 安装 Certbot
sudo apt install certbot python3-certbot-nginx

# 获取证书
sudo certbot --nginx -d your-domain.com

# 自动续期
sudo crontab -e
# 添加: 0 12 * * * /usr/bin/certbot renew --quiet
```

## 🚨 故障排除

### 常见问题

1. **端口被占用**
   ```bash
   # 查找占用端口的进程
   lsof -i :3000
   # 或者
   netstat -tulpn | grep :3000
   ```

2. **权限问题**
   ```bash
   # 确保数据目录权限正确
   sudo chown -R node:node /opt/openrouter-king-ts
   chmod 755 /opt/openrouter-king-ts/data
   ```

3. **内存不足**
   ```bash
   # 检查内存使用
   free -h
   # 增加交换空间
   sudo fallocate -l 2G /swapfile
   sudo chmod 600 /swapfile
   sudo mkswap /swapfile
   sudo swapon /swapfile
   ```

4. **数据库锁定**
   ```bash
   # 检查数据库文件权限
   ls -la data/keys.db
   # 重启应用
   pm2 restart openrouter-king-ts
   ```

### 性能优化

1. **Node.js 优化**
   ```bash
   # 设置 Node.js 内存限制
   export NODE_OPTIONS="--max-old-space-size=2048"
   ```

2. **数据库优化**
   - 定期清理旧数据
   - 使用索引优化查询
   - 考虑使用 WAL 模式

3. **缓存配置**
   - 启用 Nginx 缓存
   - 使用 Redis 缓存热点数据

## 📈 扩展部署

### 负载均衡

使用 Nginx 负载均衡多个实例：

```nginx
upstream openrouter_backend {
    server localhost:3000;
    server localhost:3001;
    server localhost:3002;
}

server {
    listen 80;
    location / {
        proxy_pass http://openrouter_backend;
    }
}
```

### 集群部署

```bash
# 使用 PM2 集群模式
pm2 start ecosystem.config.js --env production -i max
```

## 🔄 更新部署

### 滚动更新

```bash
# 1. 备份数据
cp -r data data_backup_$(date +%Y%m%d_%H%M%S)

# 2. 拉取新代码
git pull origin main

# 3. 安装依赖
npm install

# 4. 构建项目
npm run build

# 5. 重启服务
pm2 reload openrouter-king-ts
```

### 蓝绿部署

```bash
# 1. 部署到新环境
docker-compose -f docker-compose.blue.yml up -d

# 2. 健康检查
curl http://localhost:3001/health

# 3. 切换流量
# 更新负载均衡配置

# 4. 停止旧环境
docker-compose -f docker-compose.green.yml down
```

## 📞 支持

如果遇到部署问题，请检查：

1. **系统要求**: Node.js 18+, npm 8+
2. **端口可用性**: 确保 3000 端口未被占用
3. **权限设置**: 确保应用有读写数据目录的权限
4. **环境变量**: 检查所有必需的环境变量是否正确设置
5. **网络连接**: 确保可以访问 GitHub API

---

**OpenRouter King TypeScript Edition** - 高性能、可扩展的 API 密钥管理解决方案！ 🚀