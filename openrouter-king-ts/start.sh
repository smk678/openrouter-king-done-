#!/bin/bash

# OpenRouter King TypeScript Edition - 快速启动脚本
# 适用于 Linux/macOS 系统

set -e

echo "🚀 OpenRouter King TypeScript Edition - 快速启动"
echo "================================================"

# 检查 Node.js 版本
if ! command -v node &> /dev/null; then
    echo "❌ 错误: 未找到 Node.js，请先安装 Node.js 18+"
    exit 1
fi

NODE_VERSION=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
if [ "$NODE_VERSION" -lt 16 ]; then
    echo "❌ 错误: Node.js 版本过低 (当前: $(node -v))，需要 16+"
    exit 1
fi

echo "✅ Node.js 版本: $(node -v)"

# 检查 npm
if ! command -v npm &> /dev/null; then
    echo "❌ 错误: 未找到 npm"
    exit 1
fi

echo "✅ npm 版本: $(npm -v)"

# 安装依赖
echo ""
echo "📦 安装依赖..."
if [ ! -d "node_modules" ]; then
    npm install
else
    echo "✅ 依赖已存在，跳过安装"
fi

# 检查环境配置
echo ""
echo "⚙️  检查环境配置..."
if [ ! -f ".env" ]; then
    echo "📝 创建环境配置文件..."
    cp .env.example .env
    echo "⚠️  请编辑 .env 文件配置必要参数："
    echo "   - GITHUB_TOKENS: GitHub API Token"
    echo "   - ADMIN_PASSWORD: 管理员密码"
    echo ""
    read -p "是否现在编辑 .env 文件? (y/N): " edit_env
    if [[ $edit_env =~ ^[Yy]$ ]]; then
        ${EDITOR:-nano} .env
    fi
else
    echo "✅ 环境配置文件已存在"
fi

# 创建数据目录
echo ""
echo "📁 创建数据目录..."
mkdir -p data
mkdir -p logs
echo "✅ 数据目录已创建"

# 编译 TypeScript
echo ""
echo "🔨 编译 TypeScript..."
npm run build

# 启动应用
echo ""
echo "🚀 启动应用..."
echo "================================================"
echo "🌐 访问地址: http://localhost:3000"
echo "📊 管理界面: 点击标题 10 次进入管理模式"
echo "🔧 配置说明: 请查看 README.md"
echo "================================================"
echo ""

# 检查端口是否被占用
PORT=${PORT:-3000}
if lsof -Pi :$PORT -sTCP:LISTEN -t >/dev/null 2>&1; then
    echo "⚠️  端口 $PORT 已被占用，尝试使用其他端口..."
    export PORT=$((PORT + 1))
    echo "🔄 使用端口: $PORT"
fi

# 启动应用
if [ "$1" = "dev" ]; then
    echo "🔧 开发模式启动..."
    npm run dev
else
    echo "🚀 生产模式启动..."
    npm start
fi