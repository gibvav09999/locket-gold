/**
 * test-rewrite.js — kiểm tra locket_gold.js bằng cách giả lập môi trường proxy.
 * Chạy: node test-rewrite.js
 */
const fs = require('fs');
const vm = require('vm');

function run(url, bodyObj) {
  let out = null;
  const ctx = {
    $request: { url },
    $response: { body: JSON.stringify(bodyObj) },
    $done: (o) => { out = o; },
    console,
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(__dirname + '/locket_gold.js', 'utf8'), ctx);
  return out && out.body ? JSON.parse(out.body) : null;
}

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name, extra !== undefined ? JSON.stringify(extra) : ''); }
}

// 1) RevenueCat: user FREE (entitlements rỗng)
const rc = run('https://api.revenuecat.com/v1/subscribers/uid_abc', {
  subscriber: {
    original_app_user_id: 'uid_abc',
    entitlements: {},
    subscriptions: {},
    first_seen: '2025-01-01T00:00:00Z',
  },
});
check('revenuecat -> có entitlements.gold', !!(rc && rc.subscriber.entitlements.gold), rc);
check('revenuecat -> gold hết hạn 2100',
  rc && rc.subscriber.entitlements.gold.expires_date === '2100-01-01T00:00:00Z', rc);
check('revenuecat -> có subscriptions.locket_gold_lifetime',
  !!(rc && rc.subscriber.subscriptions.locket_gold_lifetime), rc);

// 2) Locket config: user thường, video 10s
const lk = run('https://api.locketcamera.com/getUserConfig', {
  result: { isGold: false, isPlus: false, maxVideoDuration: 10, subscription: 'free' },
});
check('locket -> isGold = true', lk && lk.result.isGold === true, lk);
check('locket -> maxVideoDuration = 60', lk && lk.result.maxVideoDuration === 60, lk);
check('locket -> subscription = gold_premium', lk && lk.result.subscription === 'gold_premium', lk);

// 3) Nested / mảng sâu
const deep = run('https://api.locketcamera.com/v2/me', {
  data: { profile: { isPremium: false }, list: [{ is_gold: false }] },
});
check('nested -> isPremium = true', deep && deep.data.profile.isPremium === true, deep);
check('array -> is_gold = true', deep && deep.data.list[0].is_gold === true, deep);

// 4) AI icon
const ai = run('https://api.locketcamera.com/generate_icon', { status: 'fail' });
check('ai -> status success + icon_url',
  ai && ai.status === 'success' && /dicebear/.test(ai.result.icon_url), ai);

// 5) Body không phải JSON -> $done({}) không crash
let out = null;
const ctx = {
  $request: { url: 'https://api.revenuecat.com/x' },
  $response: { body: '<html>not json</html>' },
  $done: (o) => { out = o; },
  console,
};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname + '/locket_gold.js', 'utf8'), ctx);
check('non-JSON -> $done({}) an toàn', out && Object.keys(out).length === 0, out);

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
