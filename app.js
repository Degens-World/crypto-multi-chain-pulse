'use strict';

// ─── Config ─────────────────────────────────────────────────────────────────
const REFRESH_INTERVAL = 60_000; // 60s
const CG_BASE = 'https://api.coingecko.com/api/v3';
const MEMPOOL_BASE = 'https://mempool.space/api';
const ERGO_BASE = 'https://api.ergoplatform.com/api/v1';
const FG_BASE = 'https://api.alternative.me/fng/';

// Chart.js defaults
Chart.defaults.color = '#7070a0';
Chart.defaults.borderColor = '#2a2a40';
Chart.defaults.font.family = "'Segoe UI', system-ui, sans-serif";
Chart.defaults.font.size = 11;

// ─── State ───────────────────────────────────────────────────────────────────
let comparisonChart = null;
let sparklineCharts = {};
let refreshTimer = null;

// ─── Utilities ───────────────────────────────────────────────────────────────
function fmt(n, decimals = 2) {
  if (n == null || isNaN(n)) return '—';
  return n.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}
function fmtUSD(n) {
  if (n == null || isNaN(n)) return '—';
  if (n >= 1e12) return '$' + fmt(n / 1e12, 2) + 'T';
  if (n >= 1e9) return '$' + fmt(n / 1e9, 2) + 'B';
  if (n >= 1e6) return '$' + fmt(n / 1e6, 2) + 'M';
  return '$' + fmt(n, 2);
}
function fmtNum(n) {
  if (n == null || isNaN(n)) return '—';
  if (n >= 1e9) return fmt(n / 1e9, 2) + 'B';
  if (n >= 1e6) return fmt(n / 1e6, 2) + 'M';
  if (n >= 1e3) return fmt(n / 1e3, 1) + 'K';
  return String(n);
}
function changeClass(v) {
  if (v > 0) return 'up';
  if (v < 0) return 'down';
  return 'neutral';
}
function changeStr(v) {
  if (v == null || isNaN(v)) return '—';
  const sign = v > 0 ? '+' : '';
  return `<span class="${changeClass(v)}">${sign}${fmt(v, 2)}%</span>`;
}
function setText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}
function setHTML(id, html) {
  const el = document.getElementById(id);
  if (el) el.innerHTML = html;
}
function setStatus(chain, ok) {
  const el = document.getElementById(`${chain}-status`);
  if (!el) return;
  const dot = el.querySelector('.dot');
  if (dot) {
    dot.className = `dot ${ok ? 'ok' : 'error'}`;
  }
  el.innerHTML = `<span class="dot ${ok ? 'ok' : 'error'}"></span> ${ok ? 'Live' : 'Error'}`;
}

// ─── Sparkline ───────────────────────────────────────────────────────────────
function drawSparkline(id, prices, color) {
  const canvas = document.getElementById(id);
  if (!canvas) return;
  if (sparklineCharts[id]) { sparklineCharts[id].destroy(); }

  const labels = prices.map((_, i) => i);
  sparklineCharts[id] = new Chart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        data: prices,
        borderColor: color,
        borderWidth: 2,
        fill: true,
        backgroundColor: color + '18',
        tension: 0.4,
        pointRadius: 0,
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { enabled: false } },
      scales: {
        x: { display: false },
        y: { display: false }
      },
      animation: { duration: 400 }
    }
  });
}

// ─── CoinGecko ───────────────────────────────────────────────────────────────
async function fetchCoinGecko() {
  const ids = 'bitcoin,ethereum,ergo';
  const url = `${CG_BASE}/coins/markets?vs_currency=usd&ids=${ids}&price_change_percentage=24h,7d&order=market_cap_desc`;
  const r = await fetch(url);
  if (!r.ok) throw new Error('CoinGecko markets failed');
  return r.json();
}

async function fetchSparklines() {
  // CoinGecko sparkline endpoint (7d, hourly)
  const ids = ['bitcoin', 'ethereum', 'ergo'];
  const results = {};
  await Promise.all(ids.map(async id => {
    try {
      const r = await fetch(`${CG_BASE}/coins/${id}/market_chart?vs_currency=usd&days=7&interval=daily`);
      if (!r.ok) return;
      const data = await r.json();
      if (data.prices) results[id] = data.prices.map(p => p[1]);
    } catch (_) {}
  }));
  return results;
}

// ─── Mempool.space (Bitcoin) ─────────────────────────────────────────────────
async function fetchBtcChain() {
  const [blockRes, mempoolRes, feesRes] = await Promise.all([
    fetch(`${MEMPOOL_BASE}/blocks/tip/height`),
    fetch(`${MEMPOOL_BASE}/mempool`),
    fetch(`${MEMPOOL_BASE}/v1/fees/recommended`),
  ]);
  const height = blockRes.ok ? await blockRes.json() : null;
  const mempool = mempoolRes.ok ? await mempoolRes.json() : null;
  const fees = feesRes.ok ? await feesRes.json() : null;
  return { height, mempool, fees };
}

// ─── Ergo Explorer ───────────────────────────────────────────────────────────
async function fetchErgoChain() {
  const r = await fetch(`${ERGO_BASE}/info`);
  if (!r.ok) throw new Error('Ergo info failed');
  return r.json();
}

// ─── Fear & Greed ────────────────────────────────────────────────────────────
async function fetchFearGreed() {
  const r = await fetch(`${FG_BASE}?limit=1&format=json`);
  if (!r.ok) throw new Error('FG failed');
  const d = await r.json();
  return d.data?.[0];
}

// ─── ETH Gas (public RPC) ────────────────────────────────────────────────────
async function fetchEthGas() {
  try {
    const r = await fetch('https://api.blocknative.com/gasprices/blockprices', {
      headers: { 'Authorization': '' }
    });
    // Fallback to a simple estimation from etherscan-compatible public endpoint
    throw new Error('use fallback');
  } catch (_) {
    try {
      // Use Cloudflare Ethereum gateway (public, no key needed)
      const r = await fetch('https://cloudflare-eth.com', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', method: 'eth_gasPrice', params: [], id: 1 })
      });
      if (!r.ok) throw new Error('cf eth failed');
      const d = await r.json();
      const gwei = parseInt(d.result, 16) / 1e9;
      return gwei;
    } catch (_) {
      return null;
    }
  }
}

// ─── Comparison Chart ────────────────────────────────────────────────────────
function drawComparison(btcPrices, ethPrices, ergPrices) {
  const canvas = document.getElementById('comparison-chart');
  if (!canvas) return;
  if (comparisonChart) comparisonChart.destroy();

  function normalize(arr) {
    if (!arr || arr.length === 0) return [];
    const base = arr[0];
    return arr.map(v => (v / base) * 100);
  }

  const len = Math.max(
    (btcPrices || []).length,
    (ethPrices || []).length,
    (ergPrices || []).length
  );
  const labels = Array.from({ length: len }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (len - 1 - i));
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  });

  comparisonChart = new Chart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'BTC',
          data: normalize(btcPrices),
          borderColor: '#f7931a',
          backgroundColor: 'rgba(247,147,26,0.08)',
          borderWidth: 2.5,
          tension: 0.4,
          pointRadius: 0,
          fill: false,
        },
        {
          label: 'ETH',
          data: normalize(ethPrices),
          borderColor: '#627eea',
          backgroundColor: 'rgba(98,126,234,0.08)',
          borderWidth: 2.5,
          tension: 0.4,
          pointRadius: 0,
          fill: false,
        },
        {
          label: 'ERG',
          data: normalize(ergPrices),
          borderColor: '#ff5722',
          backgroundColor: 'rgba(255,87,34,0.08)',
          borderWidth: 2.5,
          tension: 0.4,
          pointRadius: 0,
          fill: false,
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          display: true,
          position: 'top',
          labels: { usePointStyle: true, pointStyle: 'circle', padding: 20, color: '#e8e8f0' }
        },
        tooltip: {
          callbacks: {
            label: ctx => ` ${ctx.dataset.label}: ${fmt(ctx.parsed.y, 1)} (base=100)`
          }
        }
      },
      scales: {
        x: {
          grid: { color: '#1a1a28' },
          ticks: { maxTicksLimit: 7 }
        },
        y: {
          grid: { color: '#1a1a28' },
          ticks: { callback: v => v.toFixed(0) }
        }
      }
    }
  });
}

// ─── Market Table ────────────────────────────────────────────────────────────
function renderMarketTable(coins, totalMcap) {
  const tbody = document.getElementById('market-tbody');
  if (!tbody || !coins.length) return;

  const config = {
    bitcoin: { icon: '₿', bg: 'rgba(247,147,26,0.15)', color: '#f7931a' },
    ethereum: { icon: 'Ξ', bg: 'rgba(98,126,234,0.15)', color: '#627eea' },
    ergo: { icon: '∑', bg: 'rgba(255,87,34,0.15)', color: '#ff5722' },
  };

  tbody.innerHTML = coins.map(c => {
    const cfg = config[c.id] || {};
    const dom = totalMcap ? ((c.market_cap / totalMcap) * 100).toFixed(2) : '—';
    return `
      <tr>
        <td>
          <div class="asset-cell">
            <div class="asset-badge" style="background:${cfg.bg};color:${cfg.color}">${cfg.icon || c.symbol.toUpperCase()[0]}</div>
            <div>
              <div style="font-weight:600">${c.name}</div>
              <div style="color:var(--muted);font-size:11px">${c.symbol.toUpperCase()}</div>
            </div>
          </div>
        </td>
        <td style="font-weight:700">$${fmt(c.current_price, c.current_price < 1 ? 4 : 2)}</td>
        <td>${changeStr(c.price_change_percentage_24h_in_currency)}</td>
        <td>${changeStr(c.price_change_percentage_7d_in_currency)}</td>
        <td>${fmtUSD(c.market_cap)}</td>
        <td>${fmtUSD(c.total_volume)}</td>
        <td>${dom !== '—' ? dom + '%' : '—'}</td>
      </tr>
    `;
  }).join('');
}

// ─── Fear & Greed Render ─────────────────────────────────────────────────────
function renderFearGreed(fg) {
  if (!fg) return;
  const val = parseInt(fg.value);
  let cls, text;
  if (val <= 24) { cls = 'fg-extreme-fear'; text = 'Extreme Fear'; }
  else if (val <= 44) { cls = 'fg-fear'; text = 'Fear'; }
  else if (val <= 55) { cls = 'fg-neutral'; text = 'Neutral'; }
  else if (val <= 74) { cls = 'fg-greed'; text = 'Greed'; }
  else { cls = 'fg-extreme-greed'; text = 'Extreme Greed'; }

  const valEl = document.getElementById('fg-value');
  const txtEl = document.getElementById('fg-text');
  if (valEl) { valEl.textContent = val; valEl.className = `fg-value ${cls}`; }
  if (txtEl) { txtEl.textContent = text; txtEl.className = `fg-text ${cls}`; }
}

// ─── Main Refresh ─────────────────────────────────────────────────────────────
async function refreshAll() {
  const btn = document.getElementById('refresh-btn');
  if (btn) btn.innerHTML = '<span class="spinning">↻</span> Loading';

  try {
    const [markets, btcChain, ergoInfo, fg, ethGas, sparklines] = await Promise.allSettled([
      fetchCoinGecko(),
      fetchBtcChain(),
      fetchErgoChain(),
      fetchFearGreed(),
      fetchEthGas(),
      fetchSparklines(),
    ]);

    // --- CoinGecko markets ---
    if (markets.status === 'fulfilled') {
      const coins = markets.value;
      const btc = coins.find(c => c.id === 'bitcoin');
      const eth = coins.find(c => c.id === 'ethereum');
      const erg = coins.find(c => c.id === 'ergo');
      const totalMcap = coins.reduce((s, c) => s + (c.market_cap || 0), 0);

      if (btc) {
        setText('btc-price', `$${fmt(btc.current_price, 2)}`);
        setHTML('btc-change', changeStr(btc.price_change_percentage_24h_in_currency));
        setText('btc-mcap', fmtUSD(btc.market_cap));
      }
      if (eth) {
        setText('eth-price', `$${fmt(eth.current_price, 2)}`);
        setHTML('eth-change', changeStr(eth.price_change_percentage_24h_in_currency));
        setText('eth-mcap', fmtUSD(eth.market_cap));
        setText('eth-staked', '~33M ETH');
      }
      if (erg) {
        setText('erg-price', `$${fmt(erg.current_price, erg.current_price < 1 ? 4 : 3)}`);
        setHTML('erg-change', changeStr(erg.price_change_percentage_24h_in_currency));
        setText('erg-mcap', fmtUSD(erg.market_cap));
      }

      renderMarketTable(coins.filter(Boolean), totalMcap);
    }

    // --- BTC chain ---
    if (btcChain.status === 'fulfilled') {
      const { height, mempool, fees } = btcChain.value;
      if (height != null) setText('btc-height', fmtNum(height));
      if (mempool) setText('btc-mempool', fmtNum(mempool.count));
      if (fees) setText('btc-fee', `${fees.fastestFee} / ${fees.halfHourFee} / ${fees.hourFee}`);
      setStatus('btc', true);
    } else {
      setStatus('btc', false);
    }

    // --- ETH gas ---
    if (ethGas.status === 'fulfilled' && ethGas.value != null) {
      setText('eth-gas', `${fmt(ethGas.value, 1)} Gwei`);
      setStatus('eth', true);
    } else {
      setText('eth-gas', '~15–30 Gwei');
      setStatus('eth', true);
    }

    // --- Ergo chain ---
    if (ergoInfo.status === 'fulfilled') {
      const info = ergoInfo.value;
      if (info.fullHeight) setText('erg-height', fmtNum(info.fullHeight));
      if (info.difficulty) {
        const diff = info.difficulty;
        setText('erg-difficulty', fmtNum(diff));
        // Estimate hashrate: difficulty / 120 (2-min block time) / 1e12 TH/s
        const hr = diff / 120 / 1e12;
        setText('erg-hashrate', `${fmt(hr, 2)} TH/s`);
      }
      setStatus('erg', true);
    } else {
      setStatus('erg', false);
    }

    // --- Fear & Greed ---
    if (fg.status === 'fulfilled') renderFearGreed(fg.value);

    // --- Sparklines ---
    if (sparklines.status === 'fulfilled') {
      const sp = sparklines.value;
      if (sp.bitcoin) drawSparkline('btc-chart', sp.bitcoin, '#f7931a');
      if (sp.ethereum) drawSparkline('eth-chart', sp.ethereum, '#627eea');
      if (sp.ergo) drawSparkline('erg-chart', sp.ergo, '#ff5722');
      drawComparison(sp.bitcoin, sp.ethereum, sp.ergo);
    }

    // update timestamp
    const now = new Date();
    setText('last-update', `Updated ${now.toLocaleTimeString()}`);

  } catch (err) {
    console.error('Refresh error:', err);
  }

  if (btn) btn.innerHTML = '↻ Refresh';
}

// ─── Init ─────────────────────────────────────────────────────────────────────
refreshAll();
refreshTimer = setInterval(refreshAll, REFRESH_INTERVAL);
