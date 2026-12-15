# سیستەمی ئامادەبوون و تێبینی ڕۆژانەی قوتابخانەی قورئان

## ١. دروستکردنی داتابەیس لە Neon
1. بچۆ بۆ https://console.neon.tech و پڕۆژەیەکی نوێ دروست بکە.
2. لە **SQL Editor** ناوەڕۆکی فایلی `schema.sql` بە تەواوی بلکێنە و **Run** بکە.
3. لە **Connection Details** دەقی `DATABASE_URL` کۆپی بکە (دەبێت `sslmode=require`ی تێدا بێت).

## ٢. کارپێکردن لە کۆمپیوتەری خۆت
```bash
npm install
cp .env.example .env        # DATABASE_URL و JWT_SECRET پڕ بکەرەوە
npm start                   # http://localhost:3000
```
هەژمارە سەرەتاییەکان:
- بەڕێوەبەر: `admin` / `admin123`  ← **دەستبەجێ بیگۆڕە**
- مامۆستا (تاقیکردنەوە): `teacher1` و `teacher2` / `teacher123`

گۆڕینی وشەی نهێنی بەڕێوەبەر (لە Neon SQL Editor):
```sql
UPDATE users SET password_hash = crypt('وشەی-نهێنی-نوێ', gen_salt('bf',10)) WHERE username='admin';
```

## ٣. بڵاوکردنەوە لەسەر Render
1. کۆدەکە بخەرە GitHub.
2. Render → **New → Web Service** → ڕیپۆکە هەڵبژێرە.
3. Build Command: `npm install` — Start Command: `npm start`
4. Environment: `DATABASE_URL`، `JWT_SECRET` (دەقێکی درێژی هەڕەمەکی)، `NODE_ENV=production`
5. Deploy بکە.

## ٤. بڵاوکردنەوە لەسەر Railway
1. **New Project → Deploy from GitHub repo**.
2. لە Variables هەمان سێ گۆڕاوەکە زیاد بکە.
3. Railway خۆی `npm start` کار دەکات و Domain دەدات (Settings → Generate Domain).

## تێبینی گرنگ
- هەموو بەروارەکان بە کاتی `Asia/Baghdad` هەژمار دەکرێن، بەبێ گوێدانە کاتی سێرڤەر.
- کرۆنی غایبکردن ڕۆژانە کاتژمێر ٢١:٠٠ کار دەکات. لەسەر پلانە بێبەرامبەرەکانی Render سێرڤەر دەنوێت کاتێک بێ چالاکی دەبێت؛ لەو حاڵەتەدا دوگمەی «داخستنی تۆماری ئەمڕۆ» لە پانێڵی بەڕێوەبەر بەکاربهێنە، یان پلانی هەمیشە-چالاک هەڵبژێرە.
