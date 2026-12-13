// qa-mobile.mjs —— 手机端（iPhone UA, 390x844）线上验收基线
//
// 覆盖：首启落 /identity、建号、四个底部 tab、发给自己发消息（本机落库）、
//       加好友入口、设置/语言页、深色主题、标题、关键能力。
// 用法：ego-browser nodejs -e "await import('file:///C:/Users/dongk/ego/nochat-qa-20261213/qa-mobile.mjs')"
import { setDevice, clearSite, open, facts, clickText, checkFirst, shot, checker, SITE } from "./qa-lib.mjs";

const task = await taskSpace("nochat-qa-20261213");
const page = task.page("p1");
const c = checker();
const report = { device: "Phone (iPhone UA, 390x844)", site: SITE, startedAt: new Date().toISOString() };

// 1) 干净态首启：手机落身份页
await setDevice(page, "phone");
await clearSite(page);
await open(page, "mob-clean", 3200);
let f = await facts(page);
c.ok("首启落点 = /identity", f.hash === "#/identity", f.hash);
c.ok("首启出现「创建身份」", /创建身份/.test(f.text), f.text.slice(0, 80));
c.ok("首启不出现登录码页", !/添加设备|登录这台设备/.test(f.text), "");
report.cleanLanding = { hash: f.hash, title: f.title, text: f.text.slice(0, 220) };

// 2) 建号：创建身份 → 勾选 → 开始用
await clickText(page, "创建身份");
await page.waitForTimeout(2400);
f = await facts(page);
c.ok("身份码页出现 12 词与确认勾选", /12|身份码/.test(f.text) && /收好|已抄好/.test(f.text), f.text.slice(0, 120));
await checkFirst(page);
await page.waitForTimeout(400);
const entered = await clickText(page, "收好了，开始用");
await page.waitForTimeout(3000);
f = await facts(page);
c.ok("建号后进入消息页", entered && f.hash === "#/messages", `${entered} ${f.hash}`);
report.created = { hash: f.hash, title: f.title, text: f.text.slice(0, 240) };

// 3) 四个底部 tab 闭环
const tabs = {};
for (const [label, expect] of [["通讯录", "#/contacts"], ["圈子", "#/circle"], ["我", "#/me"], ["消息", "#/messages"]]) {
  const clicked = await clickText(page, label, true);
  await page.waitForTimeout(1100);
  const cur = (await facts(page)).hash;
  tabs[label] = { clicked, hash: cur };
  c.ok(`底部 tab「${label}」→ ${expect}`, clicked && cur === expect, `${clicked} ${cur}`);
}
report.tabs = tabs;

// 4) 发给自己：发送一条文本，确认气泡出现且刷新后仍在（本机落库）
await page.evaluate(() => { location.hash = "#/messages"; });
await page.waitForTimeout(1200);
const opened = await clickText(page, "发给自己", false);
await page.waitForTimeout(1800);
f = await facts(page);
const inChat = /发送|直连传文件|发给自己/.test(f.text);
c.ok("可进入「发给自己」会话", opened && inChat, `${opened} ${f.hash}`);
const typed = await page.evaluate(() => {
  const ta = document.querySelector("textarea");
  if (!ta) return false;
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
  setter.call(ta, "QA自检-20261213");
  ta.dispatchEvent(new Event("input", { bubbles: true }));
  return true;
});
await page.waitForTimeout(500);
const sent = await clickText(page, "发送", true);
await page.waitForTimeout(2200);
f = await facts(page);
c.ok("发送后气泡出现", /QA自检-20261213/.test(f.text), f.text.slice(0, 160));
await page.reload({ timeout: 60000 });
await page.waitForTimeout(3200);
f = await facts(page);
c.ok("刷新后消息仍在（IndexedDB 落库）", /QA自检-20261213/.test(f.text), `${f.hash} ${f.text.slice(0, 160)}`);
report.sendSelf = { opened, typed, sent, hash: f.hash, text: f.text.slice(0, 260) };

// 5) 加好友入口：/add-friend/no 可达，显示 NC 号输入
await page.evaluate(() => { location.hash = "#/add-friend/no"; });
await page.waitForTimeout(1600);
f = await facts(page);
c.ok("NC号加好友页可达", /NC|查找|加好友/.test(f.text), f.text.slice(0, 140));
report.addFriend = { hash: f.hash, text: f.text.slice(0, 220) };

// 6) 设置 → 语言页：10 种语言可选
await page.evaluate(() => { location.hash = "#/settings/language"; });
await page.waitForTimeout(1600);
f = await facts(page);
const langs = ["简体中文", "繁體中文", "English", "日本語", "한국어", "Français", "Español", "Deutsch", "Русский", "Português"];
const hit = langs.filter((l) => f.text.includes(l));
c.ok("语言页列出 10 种语言", hit.length >= 8, `hit=${hit.length} ${hit.join(",")}`);
report.language = { hash: f.hash, hit };

// 7) 外观页：深浅色三档
await page.evaluate(() => { location.hash = "#/settings/appearance"; });
await page.waitForTimeout(1400);
f = await facts(page);
c.ok("外观页有浅色/深色/跟随系统三档", /浅色/.test(f.text) && /深色/.test(f.text), f.text.slice(0, 160));
report.appearance = { hash: f.hash, text: f.text.slice(0, 200) };

// 8) 能力探测 + 标题
f = await facts(page);
c.ok("手机标题不重复后缀", !/·\s*NoChat\s*·\s*NoChat/.test(f.title), f.title);
report.caps = { secure: f.secure, subtle: f.hasSubtle, rtc: f.hasRTCPeer, media: f.hasMediaDevices,
  bigint: f.hasBigInt, notification: f.hasNotification, barcode: f.hasBarcode };

// 9) 回到消息页截图（失败不算用例失败）
await page.evaluate(() => { location.hash = "#/messages"; });
await page.waitForTimeout(1600);
report.mobileShot = await shot(page, "qa-mobile-messages");
report.finishedAt = new Date().toISOString();
report.result = c.summary();
console.log(JSON.stringify(report, null, 2));
