@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion

echo 🚀 OpenRouter King TypeScript Edition - 快速启动
echo ================================================

REM 检查 Node.js
where node >nul 2>&1
if %errorlevel% neq 0 (
    echo ❌ 错误: 未找到 Node.js，请先安装 Node.js 18+
    pause
    exit /b 1
)

for /f "tokens=1 delims=v" %%i in ('node -v') do set NODE_VERSION=%%i
echo ✅ Node.js 版本: %NODE_VERSION%

REM 检查 npm
where npm >nul 2>&1
if %errorlevel% neq 0 (
    echo ❌ 错误: 未找到 npm
    pause
    exit /b 1
)

for /f %%i in ('npm -v') do set NPM_VERSION=%%i
echo ✅ npm 版本: %NPM_VERSION%

REM 安装依赖
echo.
echo 📦 安装依赖...
if not exist "node_modules" (
    call npm install
    if %errorlevel% neq 0 (
        echo ❌ 依赖安装失败
        pause
        exit /b 1
    )
) else (
    echo ✅ 依赖已存在，跳过安装
)

REM 检查环境配置
echo.
echo ⚙️  检查环境配置...
if not exist ".env" (
    echo 📝 创建环境配置文件...
    copy ".env.example" ".env" >nul
    echo ⚠️  请编辑 .env 文件配置必要参数：
    echo    - GITHUB_TOKENS: GitHub API Token
    echo    - ADMIN_PASSWORD: 管理员密码
    echo.
    set /p edit_env="是否现在编辑 .env 文件? (y/N): "
    if /i "!edit_env!"=="y" (
        notepad .env
    )
) else (
    echo ✅ 环境配置文件已存在
)

REM 创建数据目录
echo.
echo 📁 创建数据目录...
if not exist "data" mkdir data
if not exist "logs" mkdir logs
echo ✅ 数据目录已创建

REM 编译 TypeScript
echo.
echo 🔨 编译 TypeScript...
call npm run build
if %errorlevel% neq 0 (
    echo ❌ TypeScript 编译失败
    pause
    exit /b 1
)

REM 启动应用
echo.
echo 🚀 启动应用...
echo ================================================
echo 🌐 访问地址: http://localhost:3000
echo 📊 管理界面: 点击标题 10 次进入管理模式
echo 🔧 配置说明: 请查看 README.md
echo ================================================
echo.

REM 检查启动模式
if "%1"=="dev" (
    echo 🔧 开发模式启动...
    call npm run dev
) else (
    echo 🚀 生产模式启动...
    call npm start
)

if %errorlevel% neq 0 (
    echo ❌ 应用启动失败
    pause
    exit /b 1
)

pause