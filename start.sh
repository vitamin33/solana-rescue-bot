#!/bin/bash
# Quick start script for Solana Rescue Bot

set -e

echo "🚀 Starting Solana Token Rescue Bot..."

# Check if .env exists
if [ ! -f .env ]; then
    echo "❌ Error: .env file not found!"
    echo "📋 Please copy .env.example to .env and configure it:"
    echo "   cp .env.example .env"
    echo "   nano .env"
    exit 1
fi

# Check if node_modules exists
if [ ! -d node_modules ]; then
    echo "📦 Installing dependencies..."
    npm install
fi

# Check if dist exists
if [ ! -d dist ]; then
    echo "🔨 Building project..."
    npm run build
fi

# Run tests
echo "🧪 Running tests..."
npm test

if [ $? -ne 0 ]; then
    echo "❌ Tests failed! Please fix errors before starting the bot."
    exit 1
fi

echo "✅ All tests passed!"
echo "🎯 Starting bot..."

# Start with PM2 if available, otherwise use node
if command -v pm2 &> /dev/null; then
    pm2 delete solana-rescue-bot 2>/dev/null || true
    pm2 start dist/index.js --name solana-rescue-bot
    pm2 logs solana-rescue-bot
else
    echo "ℹ️  PM2 not found. Starting with node (no process management)."
    echo "   For production, install PM2: npm install -g pm2"
    node dist/index.js
fi
