# F&O Breakout Intelligence V2.1 (development branch)
## Browser-only deployment
1. Create a GitHub repository using Chrome.
2. Upload all extracted files and folders, preserving `public/`, `netlify/functions/`, and `netlify.toml`.
3. Commit changes.
4. In Netlify choose Add new site → Import an existing project → GitHub → select repository.
5. Build settings: publish directory `public`; functions directory `netlify/functions`; no build command.
6. Deploy. Open the Netlify HTTPS URL on laptop and phone. On phone browser use Add to Home Screen.

No Python, Node, IDE, database, paid API or local software installation is required on your laptop.

## Included
- Responsive dashboard.
- Dynamic NSE F&O universe from NSE public market-lot CSV, exact SYMBOL column only.
- Yahoo Finance chart HTTP endpoint via Netlify Function; no yfinance package/API key.
- Bullish and bearish confirmed, near and early momentum screens.
- CSV exports.
- Historical backtest with next-session-open long/short entry, stop/target/max-holding exits (1–20 sessions), estimated costs, 1% default risk, trade log, win rate, return, profit factor and drawdown.
- Optional 70/30 chronological training/test split and parameter-grid selection.

## Data and backtest limitations
NSE and Yahoo endpoints are public, unofficial automation sources and can throttle, block, or change. Price history is underlying cash OHLCV, not official exchange-certified history. Current F&O membership is applied to historical periods, creating possible survivorship/universe bias. V1 does not include historical futures OI, option-chain PCR, delisted names, full corporate-action adjustment, market impact or portfolio-wide capital contention. If stop and target both touch within a daily candle, stop is assumed first. Backtest fills are simplified simulations.

The optimiser selects among a small fixed parameter grid on the training segment only; the later test segment is reported separately. It does not rewrite source code or guarantee future performance. Avoid repeated tuning against the same test segment.

Google Sheets is deliberately not connected until you share the destination sheet. Do not place credentials or private links in a public GitHub repository.


## V1.1 defaults
- Holding period: 1–20 trading sessions (default 20)
- Signals: bullish LONG and bearish SHORT
- Risk per trade: 1% of current simulated equity (user-adjustable)
- Both stop and target touched in the same daily candle: conservative stop-first assumption.


## Confirmed settings
- Both bullish LONG and bearish SHORT signals
- Holding period 1–20 sessions (default 20)
- 1% risk per trade (user adjustable)


## V1.2 research changes
- Confirmed breakouts require a 0.10 ATR close-through buffer, stronger direction-specific RSI, candle close-location confirmation and limited extension from EMA20.
- Stops combine recent swing structure and ATR with a minimum risk-distance floor; targets are recalculated at the simulated next-session entry for 2R.
- Backtest exits are capped at the requested end date, preventing prices after the test window from affecting exits.
- Training trades are sorted chronologically before parameter scoring.
- Profit factor is calculated from simulated currency P&L rather than unweighted trade-return percentages.
- Training parameter selection requires at least 30 trades and considers profit factor, return and drawdown. It remains a small predefined grid, not self-modifying AI.
- Stricter filters may reduce trade count; no win-rate improvement is assumed until a fresh untouched out-of-sample test confirms it.


## V1.4 strict optimisation and validation
- Optimisation is a separate optional switch. When enabled, the parameter grid is evaluated only on the first 70% chronological training window.
- The final 30% is a strict untouched out-of-sample validation window. It is not used for parameter selection.
- No baseline fallback: if no candidate passes training gates, no test result is presented as a validated strategy.
- Training gates: at least 30 portfolio trades, profit factor > 1.05, positive net return and realised-equity drawdown better than -20%.
- Test gates: at least 20 portfolio trades, profit factor > 1.00, positive net return and realised-equity drawdown better than -20%.
- Manual-parameter mode is also subject to training and out-of-sample gates.
- Stop distance is carried from signal-day structure/ATR to the next-session open; target is recalculated at 2R from the simulated entry. Stop is assumed first if stop and target touch on the same daily candle.
- Validation is a research filter, not a guarantee. Small samples fail closed; do not repeatedly tune against the same test window.


## V2.1 development changes
- Scanner excludes the current NSE session's daily candle until 15:35 India time. This avoids treating an incomplete daily bar as a confirmed breakout when the scan is run during market hours.
- Recommended main scan time: after 15:45 IST, once the daily bar and public data feed have had time to settle. Pre-market review is for context only; it is not a substitute for the completed-candle scan.
- Backtest date range defaults to the most recent six calendar months. The existing chronological 70/30 training/test gate remains in force; this is not yet a repeated rolling walk-forward test.
- Interface and cache-busting version updated to V2.1.0.
- Development is isolated on branch v2.1-development; main remains unchanged.

## V2.1 validation still required before release
- Run browser-level smoke tests against the deployed Netlify preview and verify NSE/Yahoo response behaviour.
- Run the six-month training/test backtest across the full current F&O universe and retain the exported trade log and summary.
- Add repeated walk-forward folds and report fold-by-fold stability before describing the strategy as walk-forward validated.
- Current F&O membership is still applied to historical data; survivorship bias remains.
- Daily OHLCV backtests do not model historical F&O membership, historical news, futures open interest, option-chain PCR, corporate actions comprehensively, market impact or exact brokerage fills.
- Do not interpret a positive backtest or AI-news label as a promise of future returns. Signals remain manual research candidates.

## Repeated walk-forward validation (V2.1)
The backtest now also runs expanding-window walk-forward validation when at least 80 trading sessions are available:
- First 60 trading sessions form the initial training window.
- Each subsequent complete 20-session window is a separate, non-overlapping out-of-sample fold.
- The six candidate parameter combinations are re-evaluated using only data available before each fold; the best training score is selected for that fold.
- Signals, entries and exits are constrained to each fold's date window; trades do not carry across fold boundaries.
- Fold-level and aggregate out-of-sample results are included in the performance summary export. The dashboard headline metrics show the aggregate repeated OOS result when folds are available.
- Incomplete final windows are excluded. A period shorter than 80 trading sessions cannot produce a walk-forward result.
This is expanding-window validation, not a full rolling-window test. Historical universe survivorship, unavailable historical news/institutional positioning, daily-bar fill assumptions and other data limitations remain. Treat results as research, not a forecast or guarantee.
