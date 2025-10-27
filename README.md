# Solana Token Rescue Bot

A production-grade, high-performance TypeScript bot that automatically forwards ALL incoming tokens from a compromised Solana wallet to a safe wallet using Jito MEV bundles for atomic execution.

## 🎯 Purpose

This bot rescues tokens from a compromised wallet where an attacker may have access to the private key. It monitors the wallet in real-time and instantly forwards any incoming tokens (SPL tokens, Token-2022, NFTs, LP tokens) to a safe wallet before the attacker can steal them.

## ✨ Key Features

- **⚡ Sub-second Detection**: WebSocket monitoring with <500ms detection time
- **🔒 Universal Token Support**: Works with ANY token (SPL, Token-2022, NFTs, future tokens)
- **🛡️ MEV Protection**: Uses Jito bundles for atomic execution (no front-running)
- **🔄 Auto-Reconnection**: Exponential backoff with automatic WebSocket reconnection
- **📊 Real-time Monitoring**: Structured JSON logs with performance metrics
- **🚀 High Performance**: <2 second total time from detection to submission
- **💪 Production-Ready**: TypeScript strict mode, comprehensive error handling

## 🏗️ Architecture

```
src/
├── index.ts           # Entry point, orchestration
├── config.ts          # Configuration loader
├── monitor.ts         # WebSocket listener
├── detector.ts        # Token detection logic
├── forwarder.ts       # Transaction builder
├── jito.ts            # Jito bundle sender
├── utils/
│   ├── logger.ts      # Structured logging
│   ├── retry.ts       # Retry logic
│   └── validation.ts  # Input validation
└── types.ts           # TypeScript definitions
```

## 🚀 Quick Start

### Prerequisites

- Node.js 18+
- npm or yarn
- Solana RPC endpoint with WebSocket support (Helius, QuickNode, Alchemy)
- At least 0.05 SOL in the compromised wallet for fees

### Installation

```bash
# Clone the repository
git clone https://github.com/yourusername/solana-rescue-bot.git
cd solana-rescue-bot

# Install dependencies
npm install

# Copy environment template
cp .env.example .env

# Edit .env with your settings
nano .env
```

### Configuration

Edit `.env` file with your wallet details:

```bash
# Required
COMPROMISED_WALLET=<public_key>
COMPROMISED_PRIVATE_KEY=<base58_encoded_private_key>
SAFE_WALLET=<destination_public_key>
RPC_URL=https://mainnet.helius-rpc.com/?api-key=YOUR_KEY

# Optional (with defaults shown)
PRIORITY_FEE_SOL=0.02
JITO_TIP_SOL=0.01
MIN_SOL_BALANCE=0.03
MAX_RETRIES=3
LOG_LEVEL=info
```

### Getting Your Private Key

```bash
# If you have a keypair.json file
cat keypair.json | base58

# Or use Solana CLI
solana-keygen pubkey keypair.json  # Get public key
# For private key, you'll need to manually convert the JSON array to base58
```

### Run Tests

```bash
# Build the project
npm run build

# Run test suite
npm test
```

Expected output:
```
🧪 Starting Solana Token Rescue Bot Test Suite

📊 Test Results:
════════════════════════════════════════════════════════════
✅ Configuration Loading (15ms)
✅ RPC Connection (234ms)
✅ WebSocket Connection (1205ms)
✅ SOL Balance Check (0.0456 SOL) (123ms)
✅ Jito Endpoints (8 tip accounts) (456ms)
════════════════════════════════════════════════════════════
Total: 5 | Passed: 5 | Failed: 0
```

### Start the Bot

```bash
# Production mode
npm start

# Development mode (with auto-reload)
npm run dev
```

## 📊 Monitoring

The bot outputs structured JSON logs for easy parsing:

```json
{
  "timestamp": "2025-10-20T10:30:45.123Z",
  "level": "info",
  "component": "RescueBot",
  "message": "Token detected",
  "metadata": {
    "mint": "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    "amount": "1000000",
    "signature": "5Kd...",
    "slot": 245678901
  }
}
```

## 🔧 Troubleshooting

### Common Issues

#### "Insufficient SOL balance"
- Ensure the compromised wallet has at least `MIN_SOL_BALANCE` SOL
- Default is 0.03 SOL (covers priority fee + Jito tip)

#### "WebSocket connection failed"
- Verify your RPC URL supports WebSocket
- Try replacing `https://` with `wss://` in the error logs
- Consider using a premium RPC provider (Helius, QuickNode)

#### "All Jito endpoints failed"
- Network connectivity issues
- Try increasing `JITO_TIP_SOL` to 0.02 or higher
- Check if Jito is operational: https://jito.wtf

#### "Token not detected"
- Ensure tokens are being sent TO the compromised wallet
- Check if the transaction was successful on Solscan
- Verify WebSocket is connected (look for "WebSocket connected" log)

#### "Transaction failed to build"
- Check if destination token account needs to be created (bot does this automatically)
- Verify the token program (standard SPL vs Token-2022)
- Ensure sufficient SOL for rent exemption

### Debug Mode

Enable debug logging for more details:

```bash
LOG_LEVEL=debug npm start
```

## 🎛️ Performance Tuning

### For Maximum Speed

1. **Use Premium RPC**: Helius Pro, QuickNode, or dedicated nodes
2. **Increase Fees**: Higher priority fees = faster inclusion
   ```bash
   PRIORITY_FEE_SOL=0.05
   JITO_TIP_SOL=0.02
   ```
3. **Regional RPC**: Use RPC endpoint closest to your server
4. **Dedicated Server**: Deploy on low-latency VPS (see DEPLOYMENT.md)

### For Cost Optimization

1. **Lower Fees**: Reduce if speed is less critical
   ```bash
   PRIORITY_FEE_SOL=0.001
   JITO_TIP_SOL=0.005
   ```
2. **Shared RPC**: Use free tier (slower but cheaper)

## 📈 Metrics

The bot logs statistics every minute:

```json
{
  "timestamp": "2025-10-20T11:00:00.000Z",
  "level": "info",
  "component": "RescueBot",
  "message": "Bot statistics",
  "metadata": {
    "uptime": "2.50 hours",
    "tokensDetected": 15,
    "tokensForwarded": 14,
    "tokensFailed": 1,
    "successRate": "93.3%"
  }
}
```

## 🔐 Security Best Practices

1. **Never commit `.env`**: Added to `.gitignore` by default
2. **Use dedicated safe wallet**: Don't reuse hot wallets
3. **Rotate keys after rescue**: Generate new wallet after recovering tokens
4. **Monitor logs**: Watch for suspicious activity
5. **Limit exposure**: Only keep necessary SOL in compromised wallet

## 🚨 Emergency Stop

To stop the bot gracefully:

```bash
# Press Ctrl+C (sends SIGINT)
# Or send SIGTERM
kill -TERM <pid>
```

The bot will:
1. Stop accepting new transactions
2. Close WebSocket connection
3. Log final statistics
4. Exit cleanly

## 📚 API Reference

### Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `COMPROMISED_WALLET` | ✅ | - | Public key of monitored wallet |
| `COMPROMISED_PRIVATE_KEY` | ✅ | - | Base58-encoded private key |
| `SAFE_WALLET` | ✅ | - | Destination wallet public key |
| `RPC_URL` | ✅ | - | Solana RPC endpoint |
| `PRIORITY_FEE_SOL` | ❌ | 0.02 | Transaction priority fee |
| `JITO_TIP_SOL` | ❌ | 0.01 | Jito bundle tip amount |
| `MIN_SOL_BALANCE` | ❌ | 0.03 | Minimum SOL required |
| `MAX_RETRIES` | ❌ | 3 | Maximum retry attempts |
| `BACKUP_RPC_URLS` | ❌ | - | Comma-separated backup RPCs |
| `LOG_LEVEL` | ❌ | info | Log level (debug/info/warn/error) |

## 🧪 Testing

The test suite verifies:

1. Configuration loading and validation
2. RPC endpoint connectivity
3. WebSocket functionality
4. SOL balance sufficiency
5. Jito endpoint availability

Run with:
```bash
npm test
```

## 📦 Deployment

For production deployment to cloud servers, see [DEPLOYMENT.md](DEPLOYMENT.md).

Supported platforms:
- AWS EC2
- DigitalOcean Droplets
- Google Cloud Compute Engine
- Any Linux VPS

## 🤝 Contributing

Contributions welcome! Please:

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Submit a pull request

## ⚖️ License

MIT License - see [LICENSE](LICENSE) file for details.

## ⚠️ Disclaimer

This software is provided "as is" for educational and wallet recovery purposes only. Use at your own risk. The authors are not responsible for any losses incurred while using this bot.

**Important Notes:**
- Only use on wallets you own
- Test thoroughly before deploying
- Monitor continuously during operation
- Keep sufficient SOL for fees
- Use premium RPC for best results

## 🆘 Support

- **Issues**: [GitHub Issues](https://github.com/yourusername/solana-rescue-bot/issues)
- **Discussions**: [GitHub Discussions](https://github.com/yourusername/solana-rescue-bot/discussions)

## 📝 Changelog

### v1.0.0 (2025-10-20)
- Initial release
- WebSocket monitoring
- Jito bundle support
- Universal token detection
- Automatic reconnection
- Comprehensive logging
- Test suite

---

**Built with ❤️ for the Solana ecosystem**
