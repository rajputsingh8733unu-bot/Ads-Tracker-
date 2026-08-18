# Aurialforge Referral Bot + Dashboard

Ek hi service mein: Telegram referral bot + analytics dashboard. Render.com ke
free tier pe deploy hota hai, koi card nahi chahiye.

## Kaise kaam karta hai

- Har referrer ka apna link hota hai: `https://<tumhari-app>.onrender.com/r/<username>`
- User is link pe click karta hai → **CLICK** count hota hai → bot ke deep-link
  se open hota hai → Telegram ke through hi accurate matching hoti hai.
- User "Request to Join" bhejta hai group ke liye → **JOIN** turant count ho
  jata hai (admin approval ka wait nahi karta — jaisa tumne bola tha, sab users
  approval mein pending rahenge group mein, lekin count request bhejte hi ho
  jayega).
- Dashboard `/` pe khulta hai — Clicks, Joins, CVR, hourly chart, aur
  per-referrer leaderboard.

## Step 1 — BotFather se bot banao

1. Telegram mein `@BotFather` kholo
2. `/newbot` bhejo, naam aur username set karo
3. Jo **token** milega wo copy karke rakh lo
4. Bot ka **username** bhi note karo (bina `@` ke)

## Step 2 — Bot ko group mein admin banao

1. Bot ko apne group mein add karo
2. Usse **admin** banao — zaroori permission: **"Add Users" / "Invite via
   Link"** (chat join requests dekhne ke liye)
3. Group ka **Chat ID** note karo (negative number, `-100` se start hota hai)
4. Group ke Info → **Invite Links** → **Create New Link** → "Request to Join"
   wala option on karo, expiry mat rakhna (permanent link) → wo link copy karo

## Step 3 — Code GitHub pe daalo

1. Is poore folder ko ek naye GitHub repo mein push karo
2. Repo public ya private, dono chalega

## Step 4 — Render.com pe deploy karo

1. [render.com](https://render.com) pe free account banao
2. **New → Web Service** → apna GitHub repo select karo
3. Render `render.yaml` khud detect kar lega — build/start commands already
   set hain
4. Yeh 4 environment variables fill karo:

```
BOT_TOKEN=<BotFather se mila token>
BOT_USERNAME=<bot ka username, bina @ ke>
GROUP_ID=<group ka chat ID, jaise -1004437637377>
GROUP_INVITE_LINK=<"Request to Join" wala invite link>
```

5. **Deploy** dabao. 2-3 minute mein live ho jayega.

## Step 5 — Referral links banao

Har member ka link ho ga:

```
https://<tumhari-app>.onrender.com/r/<unka-username>
```

Yeh link distribute karo — dashboard automatically clicks aur joins track
karega.

## Free tier ka trade-off

Render ka free web service kuch der inactivity ke baad **sleep** ho jata hai.
Jab koi first request aayegi to bot/dashboard uthne mein 20-30 second lag
sakte hain. Isse avoid karne ke liye [UptimeRobot](https://uptimerobot.com)
(free) pe apni Render URL ka `/health` endpoint har 5 minute mein ping
karwa sakte ho — service kabhi sleep nahi hogi.

## Security note

Bot token kisi ke saath share mat karo aur na hi kahin publicly post karo.
Agar galti se ho gaya ho, BotFather mein jaake `/token` se turant naya token
generate kar lo aur Render ke environment variable mein update kar do.
