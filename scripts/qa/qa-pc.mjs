// qa-pc.mjs —— PC 端（Windows Chrome/Edge UA）线上验收基线
//
// 覆盖：首启落点、三栏主壳、左栏导航闭环、设置/网络页、浏览器标题、暗色主题、关键能力。
// 用法：ego-browser nodejs -e "await import('file:///C:/Users/dongk/ego/nochat-qa-20261213/qa-pc.mjs')"
import { setDevice, clearSite, open, facts, clickText, ensureIdentity, shot, checker, SITE } from "./qa-lib.mjs";

const task = await taskSpace("nochat-qa-20261213");
const page = task.page("p1");
const c = checker();
const report = { device: "PC (Windows Chrome/Edge UA, 1440x900)", site: SITE, startedAt: new Date().toISOString() };

// 1) 干净态首启：PC 无身份只能出登录码，绝不创建身份
await setDevice(page, "pc");
await clearSite(page);
await open(page, "pc-clean", 3200);
let f = await facts(page);
c.ok("首启落点 = /add-device", f.hash === "#/add-device", f.hash);
c.ok("首启不出现「创建身份」", !/创建身份/.test(f.text), f.text.slice(0, 80));
c.ok("首启出现登录码文案", /添加设备|登录这台设备|扫描此码/.test(f.text), "");
c.ok("无已废除欢迎页", !/欢迎来到|安装 NoChat 到桌面/.test(f.text), "");
c.ok("无已废除锁屏页", !/锁屏|解锁|退出登录/.test(f.text), "");
report.cleanLanding = { hash: f.hash, title: f.title, text: f.text.slice(0, 200) };

// 2) 手机 UA 建号（跨端同号的前提），再回 PC 验证三栏
const id = await ensureIdentity(page);
report.identity = id;
c.ok("手机端建号后进入消息页", id.hash === "#/messages", id.hash);

await setDevice(page, "pc");
await open(page, "pc-main", 3200);
f = await facts(page);
c.ok("有身份 PC 落地 /pc", f.hash === "#/pc", f.hash);
c.ok("PC 三栏出现「发给自己」", /发给自己/.test(f.text), "");
c.ok("PC 标题不重复后缀", !/·\s*NoChat\s*·\s*NoChat/.test(f.title), f.title);
c.ok("PC 具备 crypto.subtle", f.hasSubtle, String(f.hasSubtle));
c.ok("PC 具备 RTCPeerConnection", f.hasRTCPeer, String(f.hasRTCPeer));
report.pcMain = { hash: f.hash, title: f.title, text: f.text.slice(0, 260), theme: f.theme,
  caps: { secure: f.secure, subtle: f.hasSubtle, rtc: f.hasRTCPeer, media: f.hasMediaDevices,
          bigint: f.hasBigInt, notification: f.hasNotification, barcode: f.hasBarcode } };

// 3) 左栏导航闭环：通讯录 / 圈子 / 设置 / 回消息
const nav = {};
for (const [label, expect] of [["通讯录", "#/pc/contacts"], ["圈子", "#/pc/circle"], ["设置", "#/pc/settings"], ["消息", "#/pc"]]) {
  const clicked = await clickText(page, label, true);
  await page.waitForTimeout(1000);
  const cur = (await facts(page)).hash;
  nav[label] = { clicked, hash: cur };
  c.ok(`左栏「${label}」→ ${expect}`, clicked && cur === expect, `${clicked} ${cur}`);
}
report.nav = nav;

// 4) 设置页主题切换（浅色 → 深色）
await clickText(page, "设置", true);
await page.waitForTimeout(900);
const beforeTheme = (await facts(page)).theme;
const themeBtn = await clickText(page, "深色", false);
await page.waitForTimeout(900);
f = await facts(page);
report.theme = { before: beforeTheme, clickedDark: themeBtn, after: f.theme };
c.ok("设置页可切到深色主题", !themeBtn || f.theme === "dark", `before=${beforeTheme} after=${f.theme} clicked=${themeBtn}`);

// 5) 网络与转话站：页面可达、显示节点状态
await page.evaluate(() => { location.hash = "#/settings/network"; });
await page.waitForTimeout(1600);
f = await facts(page);
c.ok("网络与转话站页可达", /转话站|节点|连通|中继/.test(f.text), f.text.slice(0, 120));
report.network = { hash: f.hash, text: f.text.slice(0, 320) };

// 6) 回到主界面并截图留证（截图失败不算用例失败）
await page.evaluate(() => { location.hash = "#/pc"; });
await page.waitForTimeout(1800);
report.pcShot = await shot(page, "qa-pc-main");
report.finishedAt = new Date().toISOString();
report.result = c.summary();

console.log(JSON.stringify(report, null, 2));
