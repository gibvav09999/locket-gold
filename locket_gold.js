/**
 * locket_gold.js — MITM response rewriter cho Locket
 * Chạy trong: Surge / Shadowrocket / Loon / Quantumult X / Stash
 * (KHÔNG chạy trong Node — đây là script proxy, dùng $request/$response/$done)
 *
 * Tác dụng: bắt response JSON từ api.revenuecat.com và api.locketcamera.com,
 * ghi đè cờ Gold/Plus/Premium và maxVideoDuration. Không cần server riêng.
 */

var MAX_VIDEO = 60;          // đổi theo ý (giây)
var PRODUCT = 'locket_gold_lifetime';
var FLAG_KEYS = ['isGold', 'is_gold', 'isPlus', 'is_plus', 'isPremium', 'is_premium', 'gold', 'premium'];
var SUB_KEYS = ['subscription', 'plan', 'tier'];

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function walk(node, depth) {
  if (depth > 12 || node === null || typeof node !== 'object') return;

  if (Array.isArray(node)) {
    for (var i = 0; i < node.length; i++) walk(node[i], depth + 1);
    return;
  }

  for (var k in node) {
    if (!Object.prototype.hasOwnProperty.call(node, k)) continue;
    var v = node[k];

    if (FLAG_KEYS.indexOf(k) !== -1 && typeof v === 'boolean') {
      node[k] = true;
      continue;
    }
    if (SUB_KEYS.indexOf(k) !== -1 && typeof v === 'string' && /free|none|basic|trial|expired/i.test(v)) {
      node[k] = 'gold_premium';
      continue;
    }
    if ((k === 'maxVideoDuration' || k === 'max_video_duration') && typeof v === 'number') {
      node[k] = MAX_VIDEO;
      continue;
    }
    walk(v, depth + 1);
  }
}

function ensureEntitlement(root) {
  var targets = [];
  if (isPlainObject(root)) {
    targets.push(root);
    if (isPlainObject(root.result)) targets.push(root.result);
    if (isPlainObject(root.data)) targets.push(root.data);
    if (isPlainObject(root.subscriber)) targets.push(root.subscriber);
  }
  for (var i = 0; i < targets.length; i++) {
    var t = targets[i];
    if (typeof t.isGold === 'undefined') t.isGold = true;
    if (typeof t.isPlus === 'undefined') t.isPlus = true;
    if (typeof t.isPremium === 'undefined') t.isPremium = true;
    if (typeof t.maxVideoDuration === 'undefined') t.maxVideoDuration = MAX_VIDEO;
    if (!t.subscription) t.subscription = 'gold_premium';

    if (isPlainObject(t.entitlements) && !t.entitlements.gold) {
      t.entitlements.gold = {
        expires_date: '2100-01-01T00:00:00Z',
        purchase_date: '2024-01-01T00:00:00Z',
        product_identifier: PRODUCT
      };
    }
    if (isPlainObject(t.subscriptions) && !t.subscriptions[PRODUCT]) {
      t.subscriptions[PRODUCT] = {
        expires_date: '2100-01-01T00:00:00Z',
        purchase_date: '2024-01-01T00:00:00Z',
        period_type: 'normal',
        store: 'app_store',
        product_identifier: PRODUCT
      };
    }
  }
}

try {
  var url = ($request && $request.url) || '';
  var body = ($response && $response.body) || '';
  if (!body) { $done({}); }
  else {
    var obj = JSON.parse(body);
    walk(obj, 0);
    ensureEntitlement(obj);

    // Fake AI icon generator
    if (/generate_?icon|ai_?icon|\/ai\b/i.test(url)) {
      obj.status = 'success';
      obj.result = {
        icon_url: 'https://api.dicebear.com/7.x/bottts/png?seed=GoldVIP',
        is_premium: true,
        isGold: true
      };
    }

    $done({ body: JSON.stringify(obj) });
  }
} catch (e) {
  $done({});
}
