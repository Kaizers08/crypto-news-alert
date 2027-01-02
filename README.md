# News Signals

A free phone app that reads crypto and forex news, predicts UP or DOWN for the next 24 hours, and records whether each prediction was right. It also covers a few stocks and commodities.

**This is not financial advice.** No app knows what will rise. As long as it says "Still testing", there is no proof yet that the predictions are right.

## Setup

1. **GitHub:** create a public repository and push this folder to `main`.
2. **Pages:** in the repository, open Settings → Pages. Under Source, choose **GitHub Actions**.
3. **Secrets:** Settings → Secrets and variables → Actions → New repository secret.
   - `NTFY_TOPIC`: a long, random name. Treat it like a password: anyone who knows it can read and send alerts.
   - `GEMINI_API_KEY`: a free key from Google AI Studio (optional). Do not add billing to the project, so you are never charged.
4. **Phones:** install **ntfy** on Android and iPhone, then subscribe to the same topic.
5. **Test:** Actions → Update signals → Run workflow, and check "Send one test alert".
6. **App:** open `https://USERNAME.github.io/REPOSITORY/`. On Android (Chrome): menu → Add to Home screen. On iPhone (Safari): Share → Add to Home Screen.

## How it works

It runs about every 15 minutes. Each run starts the next one, because GitHub often skips the schedule. To stop it: Actions → Update signals → "..." → Disable workflow.

1. It gets the news, the economic calendar and prices.
2. Rules give each story its assets, type and direction.
3. Gemini analyses the important stories. If it is missing or used up, an open-source AI (Qwen3.5-4B) does it. If both fail, only the rules are used.
4. The prediction is recorded and marked after 24 hours. Markets that are closed are marked when they next open.
5. It sends up to 8 alerts a day. Crypto and forex come first.

An alert is sent only if the news is confirmed (official, or from two separate sources), less than 2 hours old, the signal is strong, and the AI and the rules do not disagree.

A confidence percentage appears only after 50 similar predictions have finished.

**Calendar:** its own page with the month and the day you chose, hour by hour: CPI, the jobs report, the Fed (official dates until 2027), monthly options expiry, funding, the daily candle close and the opening of the US stock market. Measured on BTC since 2023: moves are 2 times as large when the US market opens, and close to normal (1.07 times) at options expiry. Other news, such as PPI and PCE, appears only in its own week. The US market holidays of 2028 still have to be added (`site/calendar.js`).

**Big news (CPI, jobs report, Fed):** Today shows the date, the time and how much it moves crypto. In the last 24 hours, every page has a warning at the top. It becomes "No trade time now" from 30 minutes before the news until the move calms down (1 hour for CPI and the jobs report, 4 hours for the Fed). There are two phone alerts: one within the 24 hours before it (8 AM to 10 PM only) and one in the last 75 minutes. These do not count toward the 8 alerts a day. The dates until 2027 come from the BLS and the Federal Reserve (`tools/study_news.py`). Add 2028 there and run `python -m tools.study_news`.

**Market monitor:** at the top of Today. Each time a 3h or 4h candle closes, the robot checks 61 coins and lets a trained model judge every new setup. It picks only one, the one with the best chance, or none. On 3h, the target is twice as far as the stop: only about 42% win, but the wins are larger, so the result is still positive. A win rate of 80% or more (small target, large stop) was tested too: it reached 81%, but lost or broke even after fees, so it is not used. Each pick has an entry, stop and target, is recorded before the result is known (`data/picks.json`), and is marked afterwards. Both are "Still testing": the picks made money in both tests (4h: +0.05% and +0.28%, 3h: +0.47% and +0.32% each after fees), but there are too few to rule out luck. There is no phone alert for them until they are proven. The robot cannot see funding and open interest, because Binance futures blocks GitHub. Code: `tracker/watcher.py`, `tracker/reader.py`; training: `py -m tools.train_setups`, which makes `monitor_model.json`.

**Training:** a second robot (`.github/workflows/train.yml`, `tools/nightly.mjs`) runs on GitHub every hour, after a new 1h candle has closed, also when every computer and phone is off. It tries all 26 setups, long and short, with the four exits, on 1h, 4h and 8h, plus Range play and RektProof on 4h, on the 61 large coins. It counts only signals from December 29, 2026, so candles that did not exist when the rules were made. The newest hours come from Binance spot, and the futures candles replace them about a day later. It also follows **New coin short**: a pretend short 12 to 28 hours after a coin is listed on Binance futures, when sellers are ahead. On past listings it won 60% and made +3.77% each until September 2024, then 60% and +3.34% (take profit 20%, stop 20%, after fees and funding), but only +1.1% in 2026, so it is practice. The results are on the Record page. To pass, something needs 100 trades over at least 60 days, a profit, and t of 3.9 (2 for the setups that were chosen before). Nothing becomes a signal by itself. To stop it: Actions → Training → "..." → Disable workflow.

**Radar:** says UP or DOWN based on what happened more often after similar moves (about 11 months of prices). The edge is small, so many calls are still wrong and it sends no alerts. Repeat the measurement with `python tools/study_radar.py`.

## Limits

- X cannot be read directly, because it is paid. Only posts that news sites reported are included.
- The Yahoo Finance API is not official and can stop working.
- This use is a grey area in the GitHub Actions rules, and GitHub can stop it. It can also run on a PC.
- The code, news and predictions are public. The secrets are not.

## On a PC

```
python -m tracker.main run
python -m http.server 8000 -d site
python -m unittest discover -s tests
```

Feeds, coins, keywords and alert limits can be changed in `config.json`.

## LONG, SHORT or WAIT

- **LONG** or **SHORT**: appears only when similar past cases made money after estimated fees, and no other signal disagrees. It can still lose.
- **WAIT**: there is not enough to go on. You will see this most of the time.
- **Big move likely**: a move of 8% or more within 24 hours is likely. It does not say up or down.

To repeat the study: `python tools/study_radar.py` and `python tools/train_big_move.py` (the second one needs numpy).

## Spaghetti Chart

All coins in one chart, live from Binance. Choose the timeframe, the number of coins, or one coin to follow. A new coin on Binance appears while the page is open.

- The prices and the chart are live. News, LONG, SHORT and WAIT still follow the GitHub updates.
- This page uses about 45 MB of data an hour while it is open, so Wi-Fi is better.
- **Timeframe:** a dropdown like the one on TradingView (Minutes, Hours, Days). Starred ones stay as buttons beside it. The last choice is remembered.
- **Find a coin in the chart:** type a coin and choose it. Its line stands out and the others fade. If it is not in the chart yet, it is added. Clear the text to go back.
- The layout is based on "Multi-Asset Performance [Spaghetti]" by Leviathan on TradingView. The code is our own.

## Exchange and category (Spaghetti Chart)

- **Exchange:** Binance Perpetual (futures) is the default. You can also choose OKX, Bybit, BingX, Bitget or Ourbit, and Perpetual or Spot. Only coins on the chosen platform are shown.
- **Price:** always from Binance spot, so it can differ slightly from the price on other exchanges. Coins that are not on Binance spot are listed below the chart, but have no line.
- **New coins:** on Binance spot they appear at once. For the Perpetual markets of all exchanges, the app checks every 10 minutes while the Spaghetti Chart is open. The Spot lists of other exchanges are updated with each GitHub run.
- **Category:** AI, Meme, DeFi, ecosystems and more, from CoinGecko.

## Confluence indicator (BTC.D)

Five checks for altcoins: the cheat sheet, how altcoins move now, the cheat sheet on a longer timeframe, the altcoin trend and the BTC trend. It says Bullish or Bearish when 4 or more agree and none disagrees, "Leans" when one side is ahead by 2, and Mixed otherwise. It has not been shown to predict anything: the past test was close to 50% (`py -m tools.study_dominance`).

## Correlation

Green pairs move together, red pairs move in opposite directions. It includes USDT.D, BTC.D, ALTS, NASDAQ, DXY and VIX (`tracker/market.py`). It uses the last 30 finished days. Forex, DXY and commodities use hourly prices, because the forex "close" in Yahoo's daily data is the price at the start of the day.

## Category rotation (Spaghetti Chart)

Press **Category rotation** (**Categories** on a phone) to turn each category (BTC, ETH, Altcoins, AI, Meme and others) into one line. The table shows the price move, whether buyers or sellers are ahead, and whether its share of trading is growing. It cannot tell whether institutions are buying. In a test over 330 days, only 51% of the "moving into" categories beat the others the next day, so it is only for watching.

**Heatmap:** below Category rotation. One box for each category, with all its coins combined, a live percentage and the volume compared with normal. Press a box to see its coins. You can choose a time from 5 minutes to 7 days.

## Tools (setups, EMA 36, pulse, volatility)

The ideas are based on tools by KreiosLabs and Laevitas. The code and data are our own (`site/tools.js`), and follow the live prices of the platform you choose. They do not change LONG, SHORT, WAIT or the alerts.

### The pages

- **Menu:** at the top only, with 4 buttons: **Today** (Overview, Calendar, Record), **Scanner** (Setup bids, Setups, Watchlist, Try-out, Range play, RektProof, Indicators, EMA 36, Radar), **Strategies** (Strategy bids, Crash buy, Panic buy, Monitor picks) and **Market** (Pulse, BTC.D, TOTAL3, Volatility, Correlation, Spaghetti, Market emotions). The line under the menu is the market: green is the share of coins that rose in 24 hours, red the share that fell. The menu hides when you scroll down and comes back when you scroll up.
- **Page layout:** the name and **Find a coin** at the top, one row with the main choices, then a short answer and the list. Choices that are not needed every day (such as Strategy, Signals only and Exit in Setup bids) are under **Filters**, which says how many are on. The platform and coins are under **Change**. Long explanations are folded into one line that you can open. In Setups, each coin shows 3 setups at first.
- **Real price of each exchange:** in the large chart of a coin, choose **TradingView** under **Chart**, then the exchange: Binance, OKX, Bybit, BingX, Bitget, Gate, HTX, KuCoin, MEXC or Phemex. The live chart of that exchange opens inside the app, also when your network blocks the exchange itself. The app cannot read that price, so its setups and bids are not drawn there.
- **Page of each coin:** press any coin to see its chart (`#/coin/LINK`), as Candles or a Line, with an explanation, the EMA 36 and its normal move. It also has a TradingView chart for the exchange you choose: Binance, OKX, Bybit, BingX, Bitget, Gate, HTX, KuCoin, MEXC or Phemex. The app can only display that chart; it cannot read its numbers.
- **Arrow to TradingView (↗):** on every chart of one coin, and on each coin with a small chart. It opens the same coin and timeframe on TradingView in a new tab, for the platform you chose. Crash buy, Panic buy, Monitor picks, Spaghetti and the news pages use Binance spot, as their charts do. Some coins or timeframes may need a TradingView account.
- **How to use:** Pulse and Volatility have steps at the top that you can open.

### Data

- **Ourbit (`site/ourbit.js`, `tracker/ourbit.py`):** Ourbit does not let websites read its candles, but it sends its live futures prices. So the tracker copies the candles of the large coins at each update, and publishes them with the site (they are not saved in the repository). On Ourbit Perpetual, the 57 large coins it sells use its own candles and prices on 1h, 2h, 3h, 4h, 8h, 1D and 1W. They are marked “Ourbit candles”. What happened after the last copy, and candles older than the last 500, come from Binance futures. Other coins and timeframes under 1h use Binance futures. Above each chart you see how far apart the two prices are, and a link to the coin on Ourbit. Ourbit Spot has the coins of Ourbit with Binance spot prices. TradingView has no Ourbit charts, so it shows Binance.
- **Platform and market:** Binance, OKX, Bybit, Bitget, Gate, HTX, BingX or Ourbit; Perpetual or Spot (futures with an end date are hidden for now, because there is too little data); the Top 100 or every coin listed there (`site/feed.js`). If a platform cannot be read (blocked on the network, or BingX, which does not let websites read it), the app still shows the coins of that platform, but with prices and candles from Binance futures. The app waits only 2 seconds, remembers a blocked platform for one day ("Binance prices" in the dropdown), and switches to the platform's own data by itself once it answers. It also says how far apart the two prices are (CoinGecko). Coins without candles are listed on the page.
- **When Binance does not answer:** the app first waits for the next minute, when Binance starts counting again, and then continues by itself. Prices stay live, because they come from the Binance futures WebSocket stream, which does not count toward the limit (`runTape` in `site/feed.js`). If there is still no list of coins after 2.5 minutes (5 minutes if a list is saved), it uses Binance spot. Gate or HTX is used only if Binance spot does not answer either.
- **Speed:** candles are saved in the browser (`site/saved.js`), so the second visit is fast and only new candles are loaded. Requests are counted even after a refresh or in another tab, to stay under the Binance limit.

### Setups and indicators

- **Setups:** 26 setups in four categories, for long and short. **Indicators:** EMA 13, 20, 36 and 50 bounce, MA 200 bounce, Supertrend bounce, Early RSI divergence. **Strategy:** Momentum, Pullback, Reversal. **Price action:** Breakout or Breakdown, Sweep, Sweep in FVG, Support bounce or Resistance rejection, Break and retest. **Trendline patterns:** Trendline bounce and break, Channel, Range, Triangle, Wedge, Flag, Pennant, Double bottom or top, Head and shoulders. Platform, timeframe, category, setups and indicators are dropdowns. The direction and starred items are buttons; 15m, 1h, 4h and 1D, and MA 200 bounce, Momentum, Breakout and Sweep are starred at first. Star the timeframes you like to keep them as buttons beside the dropdown (saved on the device). In the strategy dropdown, press "Add or remove setups" to search, add and remove. It shows how many coins were checked and how many have each setup now. Once you have chosen one, it shows how many coins stay if you add another. Each setup also has a star that turns it into a button. You can filter by several setups at once: all of them (in the same direction) or any of them. They work from 1m to 1W (the chart goes to 1M). 15m to 1D were tested on past data. **Confirmed:** the candle has closed. **Forming:** it is still open, so the setup can disappear. **Weakening:** it was there on the last closed candle, but not now.
- **Time of each setup:** when it formed, was confirmed and weakened, in the time of your phone or computer. Confirmed is the candle close. Forming and Weakening are estimated from smaller candles if they happened before you opened the page.
- **One timeframe only:** you see only the setups and bids of the timeframe you pressed. Only 4h has signals, because only 4h has a setup that passed the test; the others are practice.
- **Indicators:** Hue (a band from the EMA 34 of the high to the EMA 39 of the low, with the EMA 36 in the middle), Hull (Hma 55), EMA 36, EMA 13, MA 200 and RSI divergence (RSI 14, 5 candles on each side of every turn, up to 60 candles apart). The chart has the RSI under the candles and a line for each divergence. 1,509 divergence rules were tested on 7 timeframes and none passed, so it is only for confirmation and has no vote in the signals. You can add or remove each one, or combine them all. The chart, the list of coins that agree, and "indicators agree" in Setups all follow the same choice. In our test, none of them clearly made money after fees, so they are only for confirmation. The settings of Hue and Hull can be changed (Hue settings, Hull settings) and are saved on the device. Hull was tested with lengths 55 and 200 only.
- **Status (Setups and Indicators):** shows only Confirmed, Forming or Weakening, with the number of coins for each. Indicators has no Weakening.
- **EMA 36:** whether a coin is above or below its EMA 36 on 1h, 4h and 1D. It is also shown beside a crypto LONG or SHORT.
- **Pulse:** a dashboard of the whole market: the Bitcoin trend on five timeframes, the strongest sectors (the middle coin of each), how many coins were in each trend over the last 30 candles, top gainers and losers, and sentiment. There are two sets of averages: **Fast** (EMA 22, MA 25, MA 35; the default) and **Slow** (EMA 13, EMA 36, MA 200). KreiosLabs does not publish the averages of its Market Pulse. Fast was the closest simple match to their chart on December 26, 2026: 7% of coins were in a different trend, compared with 28% for Slow.
- **Volatility:** how large the expected move is. For BTC, ETH, SOL, XRP, HYPE, AVAX and TRX it comes from Deribit options. For each coin it comes from the last 7 days of candles. It is only the size of the move, not the direction.

### Charts and drawing

- **Automatic drawing:** in a coin's chart, press **Trendlines** or **Support and resistance** and the app draws and reads them (`site/patterns.js`). It is free and our own code. It is off at first and your choice is remembered. If there is no pattern, it draws the clearest line, or says that there is none.
- **Older candles and your own drawings:** drag the chart to the right to go back in time; older candles load by themselves, back to the very first one. The drawing tools are beside the chart (`site/draw.js`): trend line, ray, extended line, arrow, horizontal and vertical line, parallel channel, Fib retracement and extension, long and short position, rectangle, brush, text and measure. There is a magnet, undo, redo, hide and delete. Drawings are saved on the device for each coin and appear on every timeframe. Shortcuts: Alt+T, Alt+H, Alt+V, Alt+F, Ctrl+Z, Delete and Esc. **Favorite tools:** every drawing tool has a ★, and starred tools are in a small bar that you can drag on the chart.
- **Analysis on the chart itself (`site/trades.js`):** the app draws its own plan: where it would buy, take profit and give up, the expected move, and its earlier pretend trades with their results. It is in Crash buy, Panic buy and Monitor picks (choose the coin and the chart timeframe), and in the chart of a coin with the **Setup trades** button (on at first). Everything is pretend; no order is ever sent. Results include 0.2% fees. Most setups did not pass the test.
- **Technical analysis on the chart:** every step of the strategy has a number, on the chart and in the explanation below it: the trend (MA 200 of the right timeframe), the candles that were measured, the distance to the buy, target and stop in ATR, and the latest time. Trendlines, support and resistance are included. Under **Draw for me** you can hide each one (**Strategy steps**, **Trendlines**, **Support and resistance**). Under **Show**, you can open an earlier trade and see the analysis of that moment, without using any later candle.
- **Earlier bids:** a dropdown to see earlier bids on the chart: Worked, Did not work, or Not bought. Under **Show**, you can open one and see the analysis of that time.
- **Chart for each coin in Setup bids (`site/setup_look.js`):** each coin has a small chart with the line and name of the setup, and where to bid, take profit and give up. Signals come first, and those that did not pass the test are marked **Practice**. Press the coin for the large chart.
- **Learn each setup (Setups and Watchlist, `site/setup_guide.js`):** open a coin and choose one of its setups. Numbers on the chart show how it was plotted. Under the chart: why the app found it, a checklist with the real values of that candle, the four checks for a bid, entry, give up and take profit with the sum behind them, and the test result. **Teach me, step by step** draws it one part at a time. **Plot it yourself** has the steps for TradingView. **Download this setup** saves the chart and the words as a picture. “The app's bid” shows the chart as before.
- **Learn the setups:** at the top of Setups: all 26 setups with the idea, checklist, plotting steps, test result with the number of trades, and a real win and loss when there is one. Also as a PDF. English or Tagalog, with one button. The checklist is worked out again from the candles; in 937,404 checks on 80 coins it always agreed with the rules of the app. The lessons change no rule and no bid. After the words change, make the PDFs again with `tools/manual.mjs`.
- **Loss review (`site/losses.js`):** every losing bid in Setup bids, Try-out, Range play and RektProof says why it lost: Bitcoin turned against it, it almost won, it was stopped before the price reached take profit, it was wrong from the start, it turned halfway, or it closed before reaching a price. It also names warning signs that were already there before the entry. History shows all reasons together and how often the wins had Bitcoin against them too. The hourly training counts the reasons of the setups it follows (Record, Training). In the long tests of the 4h signal with the Small stop, Bitcoin was the main reason in 67% of the losses (older) and 50% (later). Six warning signs were tested and none was clear in both periods, so the review changes no rule.

### Bids

- **Signal or practice:** it is a **Signal** only if the setup made money after fees in two separate periods (`tools/study_setup_bids.mjs`). Out of about 500 results, only one passed: **Trendline break short on 4h** (64% and 61% won, +1.35% and +0.96% each, when entering at the candle close), and only on 61 large coins. On other coins it was only 52% and +0.04%. Everything else is practice.
- **Setup bids:** only one bid per coin, after the candle closes, and only if it passes four checks: the coin is on the right side of its MA 200, Bitcoin is on the right side of its MA 200, the indicators agree, and the price is not far from the EMA 36 yet. It works on every timeframe. The strategies are listed; press one and its coins appear under it, by Current, Working, Waiting or History. There are four ways to **Exit**, and these results are only for Trendline break short on 4h (first the period until September 2024, then the later one):

  | Exit | Take profit and stop | Won | Each, after fees |
  |---|---|---|---|
  | **Small stop** (default) | Stop 1.5 ATR, take profit 3 ATR (RR 1:2) | 45% and 44% | +1.06% and +1.08% |
  | **Balanced** | Both 2 ATR, 24 candles at most | 60% and 59% | +0.93% and +0.85% |
  | **Take half early** | Half at 1 ATR, then the stop moves to the entry and the rest goes for 3 ATR | 75% and 74% | +0.69% and +0.73% |
  | **High win rate** | Take profit 1 ATR, stop 3 ATR, 48 candles at most | 79% and 83% | +0.37% and +0.85% |

  With High win rate, one full loss is as big as about 3 wins.
- **Which setups work:** Setup bids shows the result of every setup on the chosen timeframe, and why the app placed a bid on each coin.
- **Waiting bid:** after a setup, the app places a bid 0.1 ATR better than the candle close (0.25 ATR in Try-out), and it no longer moves. It waits for 6 candles; if the price does not reach it, it ends (Not bought). In the test with the Balanced exit, Trendline break short on 4h: 60% and +0.93% (until September 2024), then 59% and +0.85%, and 9 out of 10 bids are filled. Bid right away: one candle late, less than half of the profit was left. **Planned** is a setup that is still forming. On the 60 most traded coins of each time (without looking ahead): 59% and +1.09%, then 58% and +1.27%.
- **The bid does not move:** once Crash buy or Panic buy has placed a bid, its price stays the same until it is bought, the trend ends, or the market moves more than 1 ATR away. Only then does the app think of a new one. This was tested against a new price on every candle (`KEEP=0` in `tools/study_crash.mjs`): the results were almost the same. A bid that is never adjusted did worse. The robot keeps the bids (`data/dips.json`), and the page follows them.
- **A bid stops:** when the price touches the take profit or stop, the bid ends at once, even if the candle is still open. Only then does the app look for a new setup. Crash buy and Panic buy give up only when a candle closes under the stop, because that is how they were tested.
- **Separate bids:** **Setup bids** in the Scanner (from Setups, by timeframe) and **Strategy bids** in Strategies (Crash buy, Panic buy, Monitor picks). Both have **Working** (already in) and **Waiting** (the price has not reached the bid yet). **New** means less than 12 hours old. All bids are pretend.
- **History:** every finished bid, with Wins, Losses and Not bought, the setup that was used, and the win rate and profit of each setup after fees. Press one to see its chart at that time. Strategy bids also has the earlier bids of Crash buy and Panic buy from the last 1,000 candles, with a choice of timeframe.
- **Sort by time:** in Setup bids, Try-out, Range play and RektProof, the list can be sorted by strategy, newest (Latest first) or oldest (Oldest first). Coins always stay under their strategy. Only “One list, latest first” puts all bids in one list. The time is when the bid was placed, or when it closed under History.
- **Direction:** in Setup bids, Try-out, Range play and RektProof you can choose Both, Long or Short, as in Setups. Each tab has its own choice, and the counts and History follow it. The setups of Try-out are short only.
- **Timeframe:** the choice at the top ("Bids on") decides which bids appear. Inside a chart ("View chart on"), you can look at any timeframe and the bid does not change. This is the same in Setup bids, Setups, Watchlist, Try-out, Indicators, Range play and RektProof. In Range play and RektProof, the app checks all 13 timeframes a little at a time while the tab is open, and shows the number of bids under "Bids on every timeframe".

### Try-out, Range play and RektProof

- **Combined strategies (RektProof):** buttons at the top of the tab. Choose all nine strategies or only some of them, and how many must agree (2, 3 or 4). When a strategy enters while enough of the others already have a bid working on the same coin in the same direction, that is one combined bid, with the prices of the strategy that joined last. Each row says which strategies agree and which are against. “One by one” shows the lists as before. The choice is remembered in the browser. The rule is `mixBids` in `site/plays.js`, and the results are `PLAY_MIX` in `site/play_tests.js`.
- **Trade plan (RektProof, `site/rekt_guide.js`):** under the chart of every bid: why this coin was chosen, what each number on the chart means, entry, give up and take profit with the sum behind them, all criteria with their real values, the test result and what happened. **Teach me, step by step** takes the drawings off the chart and brings them back one at a time, also those of the other strategies that agreed. **Plot it yourself** has the steps to draw the same trade by hand in TradingView. **Download this trade** saves the chart and the plan as a picture, made in the browser.
- **Manual (RektProof):** “Learn how it works” at the top of the tab: how the app picks coins, how to read the chart, and the nine strategies with criteria, plotting steps, test results and a real win and loss. It can be downloaded as a PDF. The lessons are in English or Tagalog, with one button. The criteria are checked again from the candles with the same limits (`REKT` in `site/rektproof.js`) as the rules.
- **Making the PDFs again:** `tools/manual.mjs` prints both files into `site/manual/` from the words on the page. Run it after the lessons or rules change. The date is on the first page.
- **What combining did in our tests:** with all nine, 2 or more agreeing on 4h won 34% and made +0.03% | 33% and −0.10% (until September 2024 | after it), and asking for more agreement did not help. **Best pair** (Order block with a wide stop, and Fair value gap) won 54% and made +0.91% | 54% and +0.57% on 4h, and also made a clear profit in both periods on 2h and 3h. It was the best of 361 mixes, and in the later period it was clearly better than random entries in the same trend only on 2h, so it stays practice. The training robot follows it on 4h.

- **Try-out (`site/tryout.js`):** a separate tab for setups that won often in training but are not proven yet: Trendline break short and Symmetrical triangle short on 8h, with the Take half early exit, on large coins only. They never become signals.
- **Range play (`site/range.js`) and RektProof (`site/rektproof.js`):** two separate tabs for strategies from outside: Range Deviation by @Tims9101 and ideas from the RektProof course. Large coins only, on any timeframe from 1m to 1W. The bids are practice only and never become signals. Both tabs follow `site/plays.js`: when a bid is filled, when it closes, and the drawing. The design is the same as Setup bids: press a strategy, then a coin, to see the live chart with the setup drawn on it.
- **Setup trades, Earlier bids and Show:** also in the charts of Range play and RektProof. Setup trades hides or shows the drawing of the setup, and is remembered. Earlier bids and Show have the finished bids of the coin for the chosen strategy.
- **Watchlist of each tab:** Range play and RektProof have their own watchlist and notes, separate from the Watchlist tab. They are saved in the browser you use.
- **Test of each timeframe (`site/play_tests.js`):** no setup clearly made money in both periods, on any timeframe. From 1m to 45m almost all of them lose, because the fees are larger than the move. The test period of 1m to 45m is shorter.
- **Test results on 4h (until September 2024 | after it, with fees and funding):** none passed. Range play, With the trend: 62% and +1.65% | 62% and +1.03%, but from only 150 and 236 bids, so it can be luck. RektProof, Order block with a wide stop: 52% and +0.30% | 52% and +0.20%. Fair value gap: 40% and +0.65% | 35% and −0.01%. 0 of 410 versions clearly made money in both periods.

### Crash buy and Panic buy

Complete strategies with an entry, target and stop. Each has a dropdown for the timeframe, with All chosen at first.

- **Crash buy (1h and 4h):** a strategy that buys only after a sudden drop. A buy limit far below the price (6 ATR on 1h, 4 ATR on 4h), for the 20 most traded coins, when the coin and BTC are above their MA 200. It sells at +1 ATR, or when a candle closes 3 ATR below the entry, or after 12 candles. A stricter test (the top 20 coins of each month, including those that Binance removed, 5m candles inside the trade, three starting hours for the candles, minus 0.2% fees): **1h**, 2021 to August 2024 (where the rules were chosen) 364 trades, 96.4% won, +1.25% each; September 2024 to November 2026, 110 trades, 80.0%, +0.49%. **4h**, 497 trades, 91.1%, +2.83%; then 151 trades, 80.1%, +0.55%, with a loss in 2025 and 2026. This is weaker than the first published 4h result (87.2%, +2.09%). 15m (72.8%, +0.27%) and 8h (88.6%, but −1.15%) were tested too, and were not added. Both are "Still testing". The robot marks each trade with closed candles (`data/dips.json`). Code: `tracker/dips.py`, `site/dips.js`; test: `node --max-old-space-size=6000 tools/study_crash.mjs 60` (or `240`).
- **Panic buy (15m scalp, 2h intraday, 4h day trade):** like Crash buy, but the buy limit is far below the lowest price of the last candles. 15m: 10 ATR below the low of 24 candles, target +2 ATR, when the coin and BTC are above their MA 200 on 4h. 2h: 3 ATR below the low of 96 candles, and 4h: 3 ATR below the low of 24 candles, target +1 ATR, when both are below their MA 200 on 4h. It stops when a candle closes 6 ATR below the entry, or after 12 candles. Test after 0.2% fees, September 2024 to November 2026: **15m** 118 trades, 89.8% won, +0.84%; **2h** 333 trades, 90.1%, +1.63%; **4h** 194 trades, 91.2%, +2.57%. On 20 other coins (rank 21 to 40) that were not used to choose the rules: 96.9% and +0.39%; 88.9% and +1.16%; 91.9% and +2.72%, but some single trades lost 43% to 60%. The falling market rule on 2h and 4h was chosen after seeing the newer trades. Test: `node --max-old-space-size=6000 tools/study_crash.mjs 15 panic` (or `120`, `240`; add `next` for the other coins).

### Tests and training of the setups

**Test results** (`py -m tools.study_setups`, a few minutes when candles are already saved): of the first setups, only Momentum long on 4h clearly beat the average coin (+0.30% per 14 candles). Of the added ones, only MA 200 bounce long on 1h passed, with a small profit (+0.09%). Of the trendline patterns and support and resistance (208 results), only Descending triangle short on 4h passed: +0.23% after fees in 633 cases. With this many tests, that can be luck. EMA 36 bounce and the others did not pass, so they are only for finding and confirming. The price stayed within the expected 24-hour move in 72% of cases (78% for BTC with Deribit).

**Training of the setups** (`py -m tools.train_setups`, needs Node; a few minutes for each timeframe): one model for each timeframe from 1m to 1D, with all 26 setups and 61 coins. The rules were set before the first test. The model was tested on candles it had never seen. The best group won more often than the weakest one on every timeframe, but no timeframe can be expected to make money after 0.2% fees. Only 1m passed the rule for ranking, and its best group still made −0.19% a trade. So setups have no grade in the app; the full results are under "How each setup did on past candles". 1W and 1M have too few candles to train. Coins that no longer exist are not included, so the real result can be lower.

## Market emotions

The tab is under **Market**, at the end after Spaghetti. It has a gauge with a needle for all coins now, and one for the Fear & Greed Index. It shows which coins are greedy and which are fearful, from 0 (fear) to 100 (greed), on the chosen timeframe. The score comes from the RSI, where the price is within the last 50 candles, and its distance from the EMA 36. Beside it is the Fear & Greed Index of alternative.me, which GitHub reads once an hour. It is not a signal: in a test on 61 coins, what greedy and fearful coins did next was almost the same as other coins.

**Market cycle:** 13 stages from Disbelief and Hope to Capitulation and Depression, for BTC and every coin. The stage comes from the EMA 36, the MA 200, the distance from the MA 200, and the score. Press a stage to see its coins. This is not a signal either: no stage was clearly better in both test periods.

## BTC.D (Bitcoin dominance)

This tab shows Bitcoin's share of the total value of crypto, from 1m to 1M. It is only extra confirmation and does not change LONG, SHORT or WAIT.

- **Timeframe:** at the top, and it stays with you while you scroll. Timeframes with a ★ are buttons, and all 13 are in the dropdown. The ★ is shared with Tools. The whole page follows it.
- **The large answer:** whether altcoins are rising, falling or not moving now, and which is stronger, Bitcoin or altcoins. It is live and not a prediction.
- **Blinking green:** the row of the cheat sheet that is happening and right at this moment. **Yellow:** it is happening, but altcoins are not doing what it says. **CLOSEST NOW:** the closest row, but BTC.D is hardly moving.
- **BTC.D or BTC:** the “Show” dropdown at the top of the tab switches to a page for Bitcoin that works like TOTAL3: the live chart with your own drawings, and the same seven strategies, one by one or combined. It uses the chosen platform and has its own test results. The choice and the timeframe are kept. On 4h, all combined with 2 or more agreeing won 36% and made −0.10% each until August 2024, then 34% and −0.19%, after a 0.2% fee. No strategy made a profit in both periods, so this is for practice.
- **BTC.D chart:** straight from TradingView. Press "Show BTC.D chart from TradingView" to open it. The app cannot read its numbers, so the calculations use Binance and CoinGecko.
- **Past test results:** results on past data. The edges are small, so they can be chance.
- **BTC dominance agrees or disagrees:** beside the LONG or SHORT of an altcoin, based on 4h.
- **Crowded coins:** coins where longs or shorts are crowded on Binance futures, based on the funding rate and open interest. It is a warning, not a signal.
- **Chart:** BTC.D, BTC and altcoins together, moving with the live Binance prices.
- The number comes from CoinGecko and then follows the live prices. The past is estimated from Binance prices and today's supply, so it can differ slightly from TradingView.

To repeat the test: `python -m tools.study_dominance` (about 4 minutes).

## TOTAL3 (`site/total3.js`)

The Market menu has a TOTAL3 tab between BTC.D and Volatility. TOTAL3 is the value of all coins except Bitcoin and Ethereum, in billions of dollars.

- **Chart:** candles from 1m to 1W with your own drawings (trend lines and the other tools), indicators, automatic trendlines, and support and resistance. Your drawings are saved in the browser. “TradingView” shows the original chart.
- **Strategies:** Trendlines, Support and resistance, Moving averages, Breakout and momentum, Chart patterns, Range play and RektProof. Use one, some or all of them, one by one or combined. Combined says long or short only when enough strategies agree (2, 3 or 4) and fewer are against it. Every signal is drawn on the chart with its reason, entry, take profit and give up.
- **How it is made:** TradingView does not let apps read its chart. The app adds up the live Binance prices of the 25 largest altcoins times their coin counts, and adds the stablecoins (history from DefiLlama). Daily moves matched the real TOTAL3 of CoinMarketCap with a correlation of 0.993 over one year. The level was set to TradingView on January 2, 2027. Going back, it was within about 2% to April 2025 and up to 18% off in 2022 to 2024.
- **Test results on 4h (January 2022 to August 2024 | after it, after a 0.2% fee):** all combined, 2 or more: 36% won and −0.07% each | 35% and −0.12%. No strategy made a clear profit on any timeframe, so this page is for reading the altcoin market and for practice. TOTAL3 cannot be bought.
