// bot.js — Telegram side. Tracks two events:
//   1. CLICK  -> counted the moment a unique per-referrer group invite link
//                is generated/shared (via the /link command below). The web
//                short link (/r/username) still works too as a fallback.
//   2. JOIN   -> user sends a "Request to Join" using a specific referrer's
//                invite link. Telegram tells us exactly which invite link
//                was used, so we know exactly who to credit — no need to
//                route the user through the bot chat first.
const { Telegraf } = require('telegraf');
const {
  recordClick,
  getReferrerForUser,
  recordJoin,
  saveInviteLink,
  getInviteLink,
  getReferrerByInviteLink,
  getReferrerSummary
} = require('./db');

const BOT_TOKEN = process.env.BOT_TOKEN;
const GROUP_ID = process.env.GROUP_ID;
const GROUP_INVITE_LINK = process.env.GROUP_INVITE_LINK;
// Telegram user ID of the admin allowed to run /link. Find your ID by
// messaging @userinfobot on Telegram. Optional but recommended.
const ADMIN_ID = process.env.ADMIN_ID;

if (!BOT_TOKEN) throw new Error('BOT_TOKEN env var is missing');
if (!GROUP_ID) throw new Error('GROUP_ID env var is missing');
if (!GROUP_INVITE_LINK) throw new Error('GROUP_INVITE_LINK env var is missing');

const bot = new Telegraf(BOT_TOKEN);

// /link <username>  → admin-only. Creates (or reuses) a unique Telegram
// invite link for that referrer. Send this link to that person; anyone who
// opens it goes STRAIGHT to the group (never through the bot chat), taps
// "Request to Join", and gets counted automatically.
bot.command('link', async (ctx) => {
  if (ADMIN_ID && String(ctx.from.id) !== String(ADMIN_ID)) {
    return ctx.reply('Sorry, only the admin can generate referral links.');
  }

  const referrer = (ctx.payload || '').trim();
  if (!referrer) {
    return ctx.reply('Usage: /link username\nExample: /link gopal');
  }

  const existing = getInviteLink(referrer, GROUP_ID);
  if (existing) {
    return ctx.reply(`Link for "${referrer}":\n${existing}`);
  }

  try {
    const invite = await ctx.telegram.createChatInviteLink(GROUP_ID, {
      name: referrer,
      creates_join_request: true
    });
    saveInviteLink(referrer, GROUP_ID, invite.invite_link);
    return ctx.reply(`✅ Link created for "${referrer}":\n${invite.invite_link}\n\nShare this — it goes straight to the group.`);
  } catch (err) {
    console.error('Failed to create invite link:', err);
    return ctx.reply('❌ Could not create invite link. Make sure the bot is an admin in the group with "Invite Users via Link" permission.');
  }
});

// /stats  → admin-only. Shows clicks + joins for every referrer, all-time.
bot.command('stats', (ctx) => {
  if (ADMIN_ID && String(ctx.from.id) !== String(ADMIN_ID)) {
    return ctx.reply('Sorry, only the admin can view stats.');
  }

  const rows = getReferrerSummary(GROUP_ID);
  if (!rows.length) {
    return ctx.reply('No clicks or joins recorded yet.');
  }

  const lines = rows.map((r, i) => {
    const cvr = r.clicks > 0 ? Math.round((r.joins / r.clicks) * 1000) / 10 : 0;
    return `${i + 1}. @${r.referrer}\n   Clicks: ${r.clicks}  |  Joins: ${r.joins}  |  CVR: ${cvr}%`;
  });

  const totalClicks = rows.reduce((s, r) => s + r.clicks, 0);
  const totalJoins = rows.reduce((s, r) => s + r.joins, 0);

  const message =
    `📊 Referral Stats (All Time)\n\n` +
    lines.join('\n\n') +
    `\n\n———\nTotal Clicks: ${totalClicks}\nTotal Joins: ${totalJoins}`;

  return ctx.reply(message);
});

// /start ref_<username>  → deep link click (fallback path, still supported)
bot.start((ctx) => {
  const payload = ctx.startPayload; // everything after ?start=
  const telegramUserId = String(ctx.from.id);

  if (payload && payload.startsWith('ref_')) {
    const referrer = payload.slice(4);
    recordClick(referrer, GROUP_ID, telegramUserId);

    return ctx.reply(
      `Welcome! 🎉\n\nTap below to join the group:`,
      {
        reply_markup: {
          inline_keyboard: [[{ text: 'Join Group', url: GROUP_INVITE_LINK }]]
        }
      }
    );
  }

  return ctx.reply('Welcome! Use a referral link to join the group.');
});

// Fires the moment someone sends a "Request to Join" — this is where we
// count the JOIN, without waiting for an admin to approve them.
bot.on('chat_join_request', async (ctx) => {
  const req = ctx.update.chat_join_request;
  const groupId = String(req.chat.id);
  if (groupId !== GROUP_ID) return; // ignore requests for other chats

  const telegramUserId = String(req.from.id);

  // Preferred path: figure out the referrer from which invite link was used.
  const usedInviteLink = req.invite_link ? req.invite_link.invite_link : null;
  let referrer = usedInviteLink ? getReferrerByInviteLink(usedInviteLink, groupId) : null;

  // Fallback: old bot-deep-link flow (in case /r/username or /start ref_ was used).
  if (!referrer) {
    referrer = getReferrerForUser(telegramUserId, groupId);
  }

  if (referrer) {
    recordJoin(referrer, telegramUserId, groupId);
  }
  // Note: the bot does NOT auto-approve. Admins keep approving manually
  // in Telegram — this only tracks/counts the request as a join.
});

function launchBot() {
  bot.launch();
  console.log('Bot launched:', bot.botInfo ? bot.botInfo.username : '(fetching info...)');
  process.once('SIGINT', () => bot.stop('SIGINT'));
  process.once('SIGTERM', () => bot.stop('SIGTERM'));
}

module.exports = { bot, launchBot };
