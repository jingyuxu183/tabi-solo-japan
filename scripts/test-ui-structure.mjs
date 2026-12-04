import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const [home, homeJs, homeCss, shared] = await Promise.all([
  readFile(resolve(root, "web/index.html"), "utf8"),
  readFile(resolve(root, "web/home.js"), "utf8"),
  readFile(resolve(root, "web/home.css"), "utf8"),
  readFile(resolve(root, "shared/memo.js"), "utf8"),
]);

// 首页：备忘收件箱
for (const id of ["memo-input", "collect", "memo-body", "copy-text", "edit-dialog", "source-dialog", "notes-box"]) assert.match(home, new RegExp(`id="${id}"`), `首页缺少 #${id}`);
assert.match(home, /data-view="date"/);
assert.match(home, /data-view="area"/);
assert.match(homeJs, /status === "queued"/, "以前带来、还没查位置的条目要在首页接着查位置");
assert.doesNotMatch(home + homeJs, /classic\.html|参考路线/, "参考路线页已下线（2026-12-04），首页不再有入口");
assert.ok(home.indexOf("memo-shared.js") < home.indexOf("home.js"), "共用逻辑要先于 home.js 加载");
assert.match(homeJs, /\/api\/collect/);
assert.match(homeJs, /\/api\/locate/);
assert.match(homeJs, /memoLocalParse\(/, "AI 不可用时要有本地拆分兜底");
assert.match(homeJs, /tabi-memo-v1/);
assert.match(homeCss, /\.sign-band/);
assert.doesNotMatch(shared, /^\s*(?:import|export)\s/m, "shared/memo.js 会被直接拼接，不能使用 import/export");
assert.doesNotMatch(homeJs, /\b(?:alert|confirm|prompt)\(/, "不使用浏览器原生弹窗");
assert.match(homeJs, /function moveItem\(/, "备忘条目要能改到别的日子");
assert.match(homeJs, /data-drag/, "按日期视图里的条目可以拖动");
assert.match(homeJs, /addEventListener\("pointerdown"/, "拖动用 Pointer Events 实现，鼠标和触屏都能拖");
assert.match(homeJs, /class="drag-handle"/, "手机上按住把手拖");
assert.doesNotMatch(homeJs, /data-move=|draggable="true"/, "不再用“移到…”下拉和浏览器自带的拖放");
assert.doesNotMatch(homeJs, /item\.slot = target\.slot/, "拖动不改用户的时段");
assert.match(home, /id="day-dialog"/);
for (const id of ["tripbar", "trip-edit", "arrange", "undo-bar", "trip-dialog", "trip-days", "arrange-dialog", "arrange-confirm", "today-tab"]) assert.match(home, new RegExp(`id="${id}"`), `首页缺少 #${id}`);
assert.match(homeJs, /\/api\/arrange/, "一键编排要调用编排接口");
assert.match(homeJs, /memoArrangeLocal\(/, "接口不可用时用本地规则编排（含攻略整组挪）");
assert.match(homeJs, /function undoArrangement\(/, "编排可以整体撤销");
assert.match(homeJs, /function routeUrl\(/, "每天有连线地图");
assert.match(homeJs, /function alignToTrip\(/, "“第 N 天”要能对应到具体日期");
assert.match(await readFile(resolve(root, "worker/runtime.js"), "utf8"), /pathname === "\/api\/arrange"/);
assert.match(home, /id="trip-stays"/, "行程设置里可以写每晚住哪");
assert.match(homeJs, /stays: currentStayValues\(\)/, "保存行程时带上每晚住哪");
assert.match(homeJs, /data-nearby=/, "每个地点有“附近”");
assert.match(homeJs, /google\.com\/maps\/search/, "附近跳到谷歌地图搜索，不调用接口");
assert.match(home, /id="source-wrong"/, "依据里可以说位置不对");
assert.match(homeJs, /fresh: wrong/, "位置不对时跳过缓存重新查");
assert.match(homeJs, /memoStripLinks\(/, "只贴链接时直接提示");
assert.match(homeJs, /data-precise=/, "按城市定位的地点可以再查具体位置");
assert.match(homeJs, /按你写的城市/, "按城市定位的要说明来历");
assert.match(homeJs, /#clear-confirm[^\n]*state\.trip = memoNormalizeTrip\(\{\}\)/, "清空时连行程设置一起清掉");
assert.match(homeJs, /addCollected\(collected\);[\s\S]{0,200}alignToTrip\(\);/, "整理后马上把“第 N 天”换成行程里的日期");
assert.match(homeJs, /NOTE_KIND_LABELS/, "其他备忘标出类别");
assert.match(homeJs, /class="memo-source"/, "改写过的备忘点开可以看原句");
assert.match(homeJs, /<details class="memo"><summary>/, "备忘平时一行，点开才显示原句和删除");
assert.match(homeJs, /function dayMemosHtml\(/, "挂在某天的备忘显示在那天里");
assert.match(homeJs, /owner\.tips/, "只和某个地点有关的备忘挂到那个地点");
assert.match(homeJs, /for \(const note of state\.notes\) if \(note\.dayKey\) note\.dayKey = memoAlignDayKey/, "设了出发日期后，备忘的“第 N 天”也换成日期");
assert.match(home, /rel="manifest"/, "可以添加到主屏幕");
assert.match(home, /rel="apple-touch-icon"/, "iPhone 主屏幕图标");
assert.match(home, /id="backup-dialog"/, "有备份与恢复");
assert.match(homeJs, /memoParseBackup\(/, "恢复前先检查备份内容");
assert.match(homeJs, /function postDayPlan\(/, "攻略的第 N 天记成一组，和已有攻略撞了时接在后面");
assert.match(homeJs, /if \(changedDay\) delete item\.group/, "手动拖过的地点不再跟着攻略那组挪");
assert.match(homeJs, /notes: JSON\.stringify\(state\.notes\)/, "撤销编排时备忘也恢复");
assert.match(homeJs, /Object\.hasOwn\(moves, item\.id\)/, "确认编排时应用整组挪动");
assert.match(homeJs, /if \(item\.group\) continue;/, "攻略里同一天的一组不建议单独挪走其中一处");
assert.match(home, /class="memo-actions"/, "复制、备份、清空放在一组：窄屏时一起换行，不把字挤成竖排");
assert.match(homeJs, /is-sat|is-sun/, "星期按日本日历的习惯标色");
console.log("Memo home page structure is present");
