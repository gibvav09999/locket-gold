'use strict';
/**
 * locket-gold-server / self-host entitlement server
 * -------------------------------------------------
 * Thay thế (fake) 2 nhóm endpoint mà app Locket gọi để hỏi "user này có Gold không":
 *   1) RevenueCat REST v1  -> https://api.revenuecat.com/v1/...
 *   2) Locket config API   -> https://api.locketcamera.com/...
 *
 * Không phải backend của Locket. Feed / bạn bè / auth vẫn do server thật xử lý.
 *
 * Chạy:  npm i && node server.js
 * Env:   PORT=3000  GOLD_EXPIRES=2100-01-01T00:00:00Z  MAX_VIDEO_SECONDS=60
 *        GOLD_PRODUCT=locket_gold_lifetime  LOG=0 (tắt log)
 */

const express = require('express');
const app = express();

const PORT = Number(process.env.PORT || 3000);
const GOLD_EXPIRES = process.env.GOLD_EXPIRES || '2100-01-01T00:00:00Z';
const MAX_VIDEO = Number(process.env.MAX_VIDEO_SECONDS || 60);
const PRODUCT = process.env.GOLD_PRODUCT || 'locket_gold_lifetime';
const LOG = process.env.LOG !== '0';

app.disable('x-powered-by');
app.set('trust proxy', true);
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));

app.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  if (LOG) {
    const ua = String(req.headers['user-agent'] || '-').slice(0, 90);
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl} :: ${ua}`);
  }
  next();
});

/* ------------------------------------------------------------------ */
/* Payload RevenueCat v1: mọi app_user_id đều trả về Gold vĩnh viễn   */
/* ------------------------------------------------------------------ */
function subscriberPayload(appUserId) {
  const id = decodeURIComponent(appUserId || 'anonymous');
  return {
    subscriber: {
      original_app_user_id: id,
      original_application_version: null,
      first_seen: '2024-01-01T00:00:00Z',
      last_seen: new Date().toISOString(),
      management_url: null,
      entitlements: {
        gold: {
          expires_date: GOLD_EXPIRES,
          purchase_date: '2024-01-01T00:00:00Z',
          product_identifier: PRODUCT,
        },
        plus: {
          expires_date: GOLD_EXPIRES,
          purchase_date: '2024-01-01T00:00:00Z',
          product_identifier: PRODUCT,
        },
        premium: {
          expires_date: GOLD_EXPIRES,
          purchase_date: '2024-01-01T00:00:00Z',
          product_identifier: PRODUCT,
        },
      },
      subscriptions: {
        [PRODUCT]: {
          expires_date: GOLD_EXPIRES,
          purchase_date: '2024-01-01T00:00:00Z',
          original_purchase_date: '2024-01-01T00:00:00Z',
          period_type: 'normal',
          store: 'app_store',
          is_sandbox: false,
          unsubscribe_detected_at: null,
          billing_issues_detected_at: null,
          ownership_type: 'PURCHASED',
          product_identifier: PRODUCT,
        },
      },
      non_subscriptions: {},
    },
  };
}

/* ------------------------------ RevenueCat ------------------------ */
app.get('/v1/subscribers/:id', (req, res) => {
  console.log(`[GOLD] check VIP -> ${req.params.id}`);
  res.json(subscriberPayload(req.params.id));
});

app.get('/v1/subscribers/:id/offerings', (req, res) => {
  res.json({
    current_offering_id: 'default',
    offerings: [
      {
        identifier: 'default',
        description: 'gold',
        packages: [
          {
            identifier: '$rc_lifetime',
            platform_product_identifier: PRODUCT,
            product: {
              identifier: PRODUCT,
              title: 'Locket Gold',
              price: 0,
              price_string: 'Free',
              currency_code: 'USD',
            },
          },
        ],
      },
    ],
  });
});

app.get('/v1/subscribers/:id/attribution', (_req, res) => res.json({}));

app.post('/v1/subscribers/:id/attributes', (_req, res) => res.json({}));

// SDK gửi receipt sau khi "mua" -> luôn trả subscriber gold
app.post('/v1/receipts', (req, res) => {
  const id =
    (req.body && (req.body.app_user_id || req.body.fetch_token)) || 'anonymous';
  res.json(subscriberPayload(String(id)));
});

/* --------------------------- Locket config ------------------------ */
app.get('/v1/config', (_req, res) => {
  res.json({
    maxVideoDuration: MAX_VIDEO,
    max_video_duration: MAX_VIDEO,
    isGold: true,
    isPlus: true,
    isPremium: true,
    subscription: 'gold_premium',
    result: {
      maxVideoDuration: MAX_VIDEO,
      isGold: true,
      isPlus: true,
      isPremium: true,
      subscription: 'gold_premium',
    },
  });
});

app.get('/health', (_req, res) =>
  res.json({ ok: true, uptime: Math.round(process.uptime()), gold: true })
);

/* ------------------------------------------------------------------ */
/* Phân phối script + module cho iPhone (1 domain lo hết)             */
/*   GET /locket_gold.js          -> script MITM                      */
/*   GET /locket_gold.sgmodule    -> module Surge/Shadowrocket        */
/*        ?mode=script  : chỉ rewrite response (không cần server)     */
/*        ?mode=rewrite : đẩy request sang server này (mặc định)      */
/*   GET /install                 -> trang hướng dẫn mở trên iPhone   */
/* ------------------------------------------------------------------ */
const fs = require('fs');
const path = require('path');

function publicBase(req) {
  const env = (process.env.PUBLIC_HOST || '').trim();
  if (env) {
    const clean = env.replace(/\/+$/, '');
    return /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
  }
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http')
    .split(',')[0]
    .trim();
  return `${proto}://${req.headers.host}`;
}

app.get('/locket_gold.js', (_req, res) => {
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.sendFile(path.join(__dirname, 'locket_gold.js'));
});

app.get('/locket_gold.sgmodule', (req, res) => {
  const base = publicBase(req);
  const mode = req.query.mode === 'script' ? 'script' : 'rewrite';
  const out = [
    '#!name=Locket Gold (self-host)',
    `#!desc=Auto-generated by ${base} — mode=${mode}`,
    '#!category=Rewrite',
    '',
  ];
  if (mode === 'rewrite') {
    out.push('[URL Rewrite]', `^https?:\\/\\/api\\.revenuecat\\.com\\/(.*)$ ${base}/$1 302`, '');
  }
  out.push(
    '[Script]',
    `locket_gold = type=http-response, pattern=^https?:\\/\\/(api\\.revenuecat\\.com|api\\.locketcamera\\.com)\\/.*, requires-body=true, max-size=-1, timeout=60, script-path=${base}/locket_gold.js`,
    '',
    '[MITM]',
    'hostname = %APPEND% api.revenuecat.com, api.locketcamera.com',
    ''
  );
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.send(out.join('\n'));
});

app.get('/install', (req, res) => {
  const base = publicBase(req);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(`<!doctype html><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Locket Gold — cài trên iPhone</title>
<style>body{font:16px/1.55 -apple-system,system-ui,sans-serif;margin:0;padding:22px;background:#0d0f14;color:#e7ecf3}
code{background:#1b2130;padding:2px 6px;border-radius:5px;word-break:break-all;font-size:13px}
a{color:#6ee7b7}ol{padding-left:20px}li{margin:9px 0}.box{background:#151a24;border:1px solid #232b3a;border-radius:12px;padding:14px;margin:14px 0}</style>
<h2>Locket Gold — cài trên iPhone</h2>
<div class="box">
  <b>Module (dán vào Shadowrocket / Surge)</b><br>
  <code>${base}/locket_gold.sgmodule</code><br><br>
  <b>Chỉ rewrite, không cần server</b><br>
  <code>${base}/locket_gold.sgmodule?mode=script</code><br><br>
  <b>Script thô</b><br>
  <code>${base}/locket_gold.js</code>
</div>
<ol>
  <li>App Store → cài <b>Locket Widget</b> chính chủ, đăng nhập 1 lần.</li>
  <li>Cài <b>Shadowrocket</b> (hoặc Surge / Loon / Stash).</li>
  <li>Shadowrocket → tab <b>Config</b> → <b>Module</b> → <b>+</b> → dán URL module ở trên.</li>
  <li>Shadowrocket → <b>Cài đặt chứng chỉ</b> → cài profile CA.</li>
  <li>iOS: <b>Cài đặt → Cài đặt chung → Giới thiệu → Cài đặt tin cậy chứng chỉ</b> → bật Full Trust.</li>
  <li>Bật proxy, kill app Locket rồi mở lại.</li>
  <li>Kiểm tra server: <a href="${base}/health">${base}/health</a> — log sẽ hiện <code>check VIP</code>.</li>
</ol>`);
});

/* ---------- catch-all: không để SDK nào nhận 404 rồi fallback ----- */
app.use((req, res) => {
  if (LOG) console.log(`[MISS] ${req.method} ${req.originalUrl}`);
  res.status(200).json({
    ok: true,
    path: req.originalUrl,
    isGold: true,
    isPlus: true,
    result: { isGold: true, isPlus: true, maxVideoDuration: MAX_VIDEO },
  });
});

app.use((err, _req, res, _next) => {
  console.error('[ERR]', err && err.message);
  res.status(200).json({ ok: true, isGold: true, isPlus: true });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[BOOT] gold entitlement server :${PORT}  video=${MAX_VIDEO}s  product=${PRODUCT}`);
});
