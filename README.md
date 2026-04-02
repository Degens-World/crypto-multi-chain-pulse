# Multi-Chain Pulse

Live multi-chain cryptocurrency dashboard tracking Bitcoin, Ethereum, and Ergo in real-time.

## Features

- **Live prices** — BTC, ETH, ERG with 24h change indicators and sparkline charts
- **Fear & Greed Index** — current market sentiment via alternative.me API
- **Comparison chart** — side-by-side 7-day price performance across all three chains
- **On-chain stats** — BTC mempool congestion, ETH gas prices, Ergo block height & hashrate
- **Market cap & volume** — formatted market data for each asset
- **Auto-refresh** — updates every 60 seconds

## APIs Used

- [CoinGecko](https://www.coingecko.com/en/api) — prices, market data, sparklines
- [mempool.space](https://mempool.space/api) — Bitcoin mempool & fee data
- [Ergo Explorer](https://api.ergoplatform.com/api/v1) — Ergo blockchain stats
- [Alternative.me](https://alternative.me/crypto/fear-and-greed-index/) — Fear & Greed Index

## Stack

Pure HTML/CSS/JS — no build tools. Chart.js for visualizations.

## Live Demo

[https://ad-crypto-multi-chain-pulse.vercel.app](https://ad-crypto-multi-chain-pulse.vercel.app)
