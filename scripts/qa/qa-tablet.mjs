// qa-tablet.mjs —— 平板端（iPad UA, 834x1112）线上验收基线
//
// 覆盖：无身份落登录码页、有身份落 /tablet、平板双栏（会话列表 + 聊天区）、
//       顶部三个动作（加好友/搜索/更多）、关键能力、标题。
// 用法：ego-browser nodejs -e "await import('file:///C:/Users/dongk/ego/nochat-qa-20261213/qa-tablet.mjs')"
import { setDevice, clearSite, open, facts, clickText, ensureIdentity, shot, checker, SITE } from "./qa-lib.mjs";

const task = await taskSpace("nochat-qa-20261213");
const page = task.page("p1");
const c = checker();
const report = { device: "Tablet (iPad UA, 834x1112)", site: SITE, startedAt: new Date().toISOString() };

// 1) 干净态首启：平板与 PC 同口径，只出登录码
await setDevice(page, "tablet");
await clearSite(page);
await open(page, "tab-clean", 3200);
let f = await facts(page);
c.ok("首启落点 = /add-device", f.hash === "#/add-device", f.hash);
c.ok("首启不出现「创建身份」", !/创建身份/.test(f.text), f.text.slice(0, 80));
c.ok("首启出现登录码文案", /添加设备|登录这台设备|扫描此码/.test(f.text), "");
report.cleanLanding = { hash: f.hash, title: f.title, text: f.text.slice(0, 220) };

// 2) 手机建号（若已有身份则复用）
const id = await ensureIdentity(page);
report.identity = id;
c.ok("手机端建号后进入消息页", id.hash === "#/messages", id.hash);

// 3) 平板有身份落地 /tablet
await setDevice(page, "tablet");
await open(page, "tab-main", 3400);
f = await facts(page);
c.ok("有身份平板落地 /tablet", f.hash === "#/tablet", f.hash);
c.ok("平板出现会话列表 / 发给自己", /发给自己|会话/.test(f.text), f.text.slice(0, 120));
c.ok("平板顶部有「加好友」动作", /加好友/.test(f.text) || f.buttons.some(b => /加好友/.test(b)), "");
c.ok("平板顶部有「搜索」动作", /搜索/.test(f.text) || f.buttons.some(b => /搜索/.test(b)), "");
c.ok("平板标题不重复后缀", !/·\s*NoChat\s*·\s*NoChat/.test(f.title), f.title);
report.tabletMain = { hash: f.hash, title: f.title, text: f.text.slice(0, 260), buttons: f.buttons.slice(0, 16),
  caps: { secure: f.secure, subtle: f.hasSubtle, rtc: f.hasRTCPeer, media: f.hasMediaDevices,
          bigint: f.hasBigInt, notification: f.hasNotification, barcode: f.hasBarcode } };

// 4) 平板进会话：点「发给自己」应进入聊天详情
const opened = await clickText(page, "发给自己", false);
await page.waitForTimeout(1400);
f = await facts(page);
c.ok("平板可进入「发给自己」会话", opened && /发消息|输入消息|发送/.test(f.text), `${opened} ${f.hash} ${f.text.slice(0, 80)}`);
report.openSelf = { clicked: opened, hash: f.hash, text: f.text.slice(0, 220) };

// 5) 平板「更多」→ /me（画布口径：平板更多入口落我页）
await page.evaluate(() => { location.hash = "#/tablet"; });
await page.waitForTimeout(1200);
const more = await clickText(page, "更多", true);
await page.waitForTimeout(1000);
f = await facts(page);
report.more = { clicked: more, hash: f.hash };

// 6) 返回平板并截图留证（失败不算用例失败）
await page.evaluate(() => { location.hash = "#/tablet"; });
await page.waitForTimeout(1600);
report.tabletShot = await shot(page, "qa-tablet-main");
report.finishedAt = new Date().toISOString();
report.result = c.summary();
console.log(JSON.stringify(report, null, 2));
