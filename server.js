// server.js — one process, one Render service: web dashboard + short link + bot.
const express = require('express');
const path = require('path');
const { getStats, recordClick } = require('./db');
const { launchBot } = require('./bot');

const app = express();
const PORT = process.env.PORT || 3000;
const BOT_USERNAME = process.env.BOT_USERNAME;
const GROUP_ID = process.env.GROUP_ID;

if (!BOT_USERNAME) throw new Error('BOT_USERNAME env var is missing');

app.use(express.static(path.join(__dirname, 'public')));

// Short link: aurialforge.onrender.com/r/<username>
// Redirects straight into the bot's deep-link start so Telegram tracks the
// click reliably (a plain web redirect into the group cannot be matched
// back to a specific referrer the way a bot deep-link can).
app.get('/r/:username', (req, res) => {
  const referrer = req.params.username;
  // Best-effort web click log (no telegram_user_id yet — that gets added
  // once they actually open the bot via the deep link below).
  recordClick(referrer, GROUP_ID, null);
  res.redirect(`https://t.me/${BOT_USERNAME}?start=ref_${encodeURIComponent(referrer)}`);
});

// Dashboard API
app.get('/api/stats', (req, res) => {
  const range = req.query.range || 'today';
  try {
    const stats = getStats(range);
    res.json(stats);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load stats' });
  }
});

app.get('/health', (req, res) => res.send('ok'));

app.listen(PORT, () => {
  console.log(`Dashboard running on port ${PORT}`);
  launchBot();
});
