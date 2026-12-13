// qa-local.mjs —— 本地 preview 产物（aec76f3 新基线）三端快速验证
// 重点：首启落点 + 通话页是否已接真实 WebRTC（CALL_SIGNAL / 已接通 / 未接通不谎报）
import { cfg, setDevice, clearSite, open, facts, checker } from "./qa-lib.mjs";
cfg.site = "http://localhost:5199/";

const task = await taskSpace("nochat-qa-20261213");
const page = task.page("p1");
const c = checker();
const report = { site: cfg.site, startedAt: new Date().toISOString() };

// 1) 三端首启落点
for (const [kind, expect] of [["phone", "#/identity"], ["pc", "#/add-device"], ["tablet", "#/add-device"]]) {
  await setDevice(page, kind);
  await clearSite(page);
  await open(page, "local-" + kind, 3000);
  const f = await facts(page);
  c.ok(`${kind} 无身份落 ${expect}`, f.hash === expect, f.hash);
}

// 2) 手机建号
await setDevice(page, "phone");
await clearSite(page);
await open(page, "local-id", 3000);
let f = await facts(page);
await page.evaluate(() => {
  const b = [...document.querySelectorAll("button")].find(x => (x.innerText || "").includes("创建身份"));
  if (b) b.click();
});
await page.waitForTimeout(2400);
await page.evaluate(() => { const cb = document.querySelector('input[type="checkbox"]'); if (cb && !cb.checked) cb.click(); });
await page.waitForTimeout(400);
await page.evaluate(() => {
  const b = [...document.querySelectorAll("button")].find(x => (x.innerText || "").includes("收好了"));
  if (b) b.click();
});
await page.waitForTimeout(2800);
f = await facts(page);
c.ok("手机建号后进 #/messages", f.hash === "#/messages", f.hash);

// 3) 通话页：直接进 /call/self（无 peer 应给错误态，绝不显示已接通）
await page.evaluate(() => { location.hash = "#/call/self"; });
await page.waitForTimeout(2500);
f = await facts(page);
const text = f.text;
c.ok("通话页可打开", /语音通话|视频通话|通话/.test(text), text.slice(0, 100));
c.ok("未接通时不显示「已接通」", !/已接通/.test(text), text.slice(0, 120));
c.ok("未接通时给出「通话未接通」或「准备中」", /通话未接通|准备中|正在接通/.test(text), text.slice(0, 120));
report.callPage = { hash: f.hash, text: text.slice(0, 260), title: f.title };

// 4) 通话页能力（真实 WebRTC 模块已打进产物）
c.ok("产物具备 RTCPeerConnection", f.hasRTCPeer, String(f.hasRTCPeer));
c.ok("产物具备 getUserMedia", f.hasMediaDevices, String(f.hasMediaDevices));

report.caps = { secure: f.secure, subtle: f.hasSubtle, rtc: f.hasRTCPeer, media: f.hasMediaDevices, bigint: f.hasBigInt };
report.finishedAt = new Date().toISOString();
report.result = c.summary();
console.log(JSON.stringify(report, null, 2));
