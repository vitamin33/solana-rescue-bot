# Quick Start Guide

Get your Solana Token Rescue Bot running in 5 minutes.

## Prerequisites

- Node.js 18+ installed
- Solana wallet private key (base58 format)
- RPC endpoint with WebSocket support
- At least 0.05 SOL in compromised wallet

## Installation (3 steps)

### 1. Install Dependencies

```bash
cd solana-rescue-bot
npm install
```

### 2. Configure Environment

```bash
cp .env.example .env
nano .env
```

**Minimum required configuration:**
```bash
COMPROMISED_WALLET=YourCompromisedWalletPublicKey
COMPROMISED_PRIVATE_KEY=YourBase58PrivateKey
SAFE_WALLET=YourSafeWalletPublicKey
RPC_URL=https://mainnet.helius-rpc.com/?api-key=YOUR_KEY
```

### 3. Run

```bash
# Quick start (recommended)
./start.sh

# OR manual start
npm run build
npm test
npm start
```

## Verify It's Working

You should see:
```json
{"timestamp":"2025-10-20T...","level":"info","component":"RescueBot","message":"✅ Bot is now active and monitoring for tokens"}
```

## Stop the Bot

```bash
# If using PM2
pm2 stop solana-rescue-bot

# If running directly
Press Ctrl+C
```

## Test Token Forwarding

Send a small amount of any SPL token to your compromised wallet. You should see:

```json
{"level":"info","component":"detector","message":"Token detected","metadata":{"mint":"..."}}
{"level":"info","component":"forwarder","message":"✅ Token rescued successfully"}
```

## Troubleshooting

### "Missing required environment variable"
→ Check your .env file has all required fields

### "Insufficient SOL balance"
→ Add at least 0.05 SOL to compromised wallet

### "WebSocket connection failed"
→ Ensure RPC URL supports WebSocket (wss://)

### "All Jito endpoints failed"
→ Check internet connection, try increasing JITO_TIP_SOL

## Next Steps

- Read [README.md](README.md) for detailed documentation
- See [DEPLOYMENT.md](DEPLOYMENT.md) for production setup
- Check [PROJECT_SUMMARY.md](PROJECT_SUMMARY.md) for architecture

## Getting Help

- Check logs: `pm2 logs solana-rescue-bot`
- Run tests: `npm test`
- Open issue: [GitHub Issues](https://github.com/yourusername/solana-rescue-bot/issues)

---

**You're all set!** The bot will now automatically forward any incoming tokens to your safe wallet. 🚀
