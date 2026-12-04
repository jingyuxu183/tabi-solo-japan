// 后端纯函数的离线测试：不联网、不需要密钥。
import assert from "node:assert/strict";
import { readFile, writeFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const [catalog, shared, runtime] = await Promise.all([readFile(resolve(root, "data/catalog.json"), "utf8"), readFile(resolve(root, "shared/memo.js"), "utf8"), readFile(resolve(root, "worker/runtime.js"), "utf8")]);
const names = ["normalizeGeoName", "regionOfPrefecture", "cityMatches", "targetGeoMatches", "normalizeDiscoveryPlan", "sourceTier", "isReviewSource", "isOfficialSource", "nameGroundedInEvidence", "mustMatchPlace", "collectSearchSources", "requestedCountFromText", "KANJI_MAP", "memoResolveDay", "memoResolveSlot", "memoLocalParse", "normalizeMemoItems", "resolveLocatedItem", "displayPrefecture", "validateLocateInput", "memoNormalizeTrip", "memoTripDays", "memoAlignDayKey", "memoArrangeRules", "memoArrangeScore", "normalizeArrangePlan", "normalizeArrangeItems", "validateArrangeInput", "fillArrangePlan", "memoStripLinks", "memoPrefDistance", "memoStayPrefecture", "memoCityKey", "memoNights", "memoDayHeading", "MEMO_MAX_ITEMS", "memoFindPlaceIn", "memoCityLevel", "normalizeMemoNotes", "memoStayUndecided", "memoBackupText", "memoParseBackup", "memoPlaceGroups", "memoArrangeLocal", "memoDayIndex", "memoCompactHeading"];
const dir = await mkdtemp(join(tmpdir(), "tabi-test-"));
const file = join(dir, "runtime.mjs");
await writeFile(file, `const ASSETS = {};\nconst CATALOG = ${catalog};\n${shared}\n${runtime}\nexport { ${names.join(", ")} };`);
const t = await import(pathToFileURL(file).href);
let count = 0;
const test = (name, fn) => { try { fn(); count += 1; } catch (error) { console.error(`✗ ${name}`); throw error; } };

const input = { query: "", base: "tokyo", month: 10, interests: [] };
const plan = (query, raw) => t.normalizeDiscoveryPlan({ target: {}, queries: [{ query: "a" }, { query: "b" }], ...raw }, { ...input, query });
const intent = (target, extra = {}) => ({ target: { regions: [], prefectures: [], city: "", named_places: [], ...target }, must_match: [], ...extra });

test("汉字对照表不会把简体字改坏", () => {
  for (const [from, to] of t.KANJI_MAP) assert.notEqual(from, to);
  for (const word of ["广岛", "德岛", "鹿儿岛", "横滨", "东京", "京都", "仙台", "宫城", "冲绳", "镰仓"]) assert.equal(t.normalizeGeoName(word), t.normalizeGeoName(t.normalizeGeoName(word)), word);
});
test("日文写法与中文写法归一后相等", () => {
  for (const [ja, zh] of [["広島県", "广岛县"], ["徳島県", "德岛县"], ["鹿児島県", "鹿儿岛县"], ["横浜市", "横滨"], ["宮城県", "宫城县"], ["沖縄県", "冲绳"], ["東京都", "东京"], ["鎌倉市", "镰仓"], ["愛媛県", "爱媛"], ["滋賀県", "滋贺县"]]) assert.equal(t.normalizeGeoName(ja), t.normalizeGeoName(zh), `${ja} / ${zh}`);
});
test("京都与北海道不被后缀规则截断", () => {
  assert.equal(t.normalizeGeoName("京都"), "京都");
  assert.equal(t.normalizeGeoName("京都府"), "京都");
  assert.equal(t.normalizeGeoName("京都市"), "京都");
  assert.equal(t.normalizeGeoName("北海道"), "北海道");
  assert.equal(t.normalizeGeoName("东京都"), "东京");
});
test("县名可以反推地区", () => {
  assert.equal(t.regionOfPrefecture("広島県"), "中国地方");
  assert.equal(t.regionOfPrefecture("宫城县"), "东北");
  assert.equal(t.regionOfPrefecture("京都府"), "关西");
  assert.equal(t.regionOfPrefecture("不存在县"), "");
});
test("城市允许包含关系，但不同城市不相等", () => {
  assert.ok(t.cityMatches("仙台市青葉区", "仙台"));
  assert.ok(t.cityMatches("大阪市", "大阪"));
  assert.ok(!t.cityMatches("名取市", "仙台"));
  assert.ok(!t.cityMatches("", "仙台"));
});
test("目的地只校验到县：广岛县内的其他城市可以通过", () => {
  const target = intent({ regions: ["中国地方"], prefectures: ["广岛县"], city: "广岛" });
  assert.ok(t.targetGeoMatches({ region: "中国地方", prefecture: "广岛县", city: "竹原市" }, target, false));
  assert.ok(t.targetGeoMatches({ region: "", prefecture: "広島県", city: "福山市" }, target, false), "漏写地区时用县名反推");
  assert.ok(!t.targetGeoMatches({ region: "中国地方", prefecture: "冈山县", city: "仓敷市" }, target, false));
  assert.ok(!t.targetGeoMatches({ region: "九州", prefecture: "福冈县", city: "福冈" }, target, false));
});
test("具体场所校验城市：仙台的店必须在仙台", () => {
  const target = intent({ regions: ["东北"], prefectures: ["宫城县"], city: "仙台" });
  assert.ok(t.targetGeoMatches({ region: "东北", prefecture: "宮城県", city: "仙台市青葉区" }, target, true));
  assert.ok(!t.targetGeoMatches({ region: "东北", prefecture: "宫城县", city: "松岛町" }, target, true));
  assert.ok(!t.targetGeoMatches({ region: "关东", prefecture: "东京都", city: "涩谷区" }, target, true));
});
test("东京的具体场所按都匹配，区名不同也通过", () => {
  const target = intent({ regions: ["关东"], prefectures: ["东京都"], city: "东京" });
  assert.ok(t.targetGeoMatches({ region: "关东", prefecture: "東京都", city: "渋谷区" }, target, true));
  assert.ok(!t.targetGeoMatches({ region: "关东", prefecture: "神奈川县", city: "横滨" }, target, true));
});
test("模型判断优先于关键词", () => {
  assert.equal(plan("想找有寺庙的安静小城", { task_type: "destination_discovery" }).task_type, "destination_discovery");
  assert.equal(plan("九州能看海的小城市，最好有好吃的拉面", { task_type: "destination_discovery" }).task_type, "destination_discovery");
  assert.equal(plan("适合买古着的街区", { task_type: "destination_discovery" }).entity_type, "other");
  assert.equal(plan("推荐三个仙台的牛舌店", { task_type: "place_search", entity_type: "restaurant" }).task_type, "place_search");
});
test("模型没给任务类型时用关键词兜底", () => {
  assert.equal(plan("推荐两家东京咖啡店", {}).task_type, "place_search");
  assert.equal(plan("推荐两家东京咖啡店", {}).entity_type, "cafe");
  assert.equal(plan("九州能看海的小城市", {}).task_type, "destination_discovery");
});
test("找目的地时县市同名的地名按县理解", () => {
  const hiroshima = plan("广岛有什么安静的街区", { task_type: "destination_discovery", target: { regions: ["中国地方"], prefectures: [], city: "广岛" } });
  assert.equal(hiroshima.target.city, "");
  assert.deepEqual(hiroshima.target.prefectures, ["广岛"]);
  const sendai = plan("仙台有哪些老街区", { task_type: "destination_discovery", target: { regions: ["东北"], prefectures: ["宫城县"], city: "仙台" } });
  assert.equal(sendai.target.city, "仙台", "非县名的城市保持不变");
  const cafe = plan("推荐两家广岛咖啡店", { task_type: "place_search", entity_type: "cafe", target: { regions: ["中国地方"], prefectures: ["广岛县"], city: "广岛" } });
  assert.equal(cafe.target.city, "广岛", "找具体场所时保留城市");
});
test("数量以用户原话为准", () => {
  assert.equal(plan("推荐三个仙台的牛舌店", { task_type: "place_search", requested_count: 5 }).requested_count, 3);
  assert.equal(plan("推荐两家东京咖啡店", { task_type: "place_search" }).requested_count, 2);
  assert.equal(plan("九州能看海的小城市", { task_type: "destination_discovery" }).requested_count, 6);
});
test("“一个人”不是结果数量", () => {
  assert.equal(t.requestedCountFromText("德岛适合一个人慢慢逛的地方"), null);
  assert.equal(t.requestedCountFromText("适合一个人吃饭的店，推荐两家"), 2);
  assert.equal(t.requestedCountFromText("推荐3家拉面店"), 3);
  assert.equal(plan("德岛适合一个人慢慢逛的地方", { task_type: "destination_discovery" }).requested_count, 6);
  assert.equal(plan("东京适合一个人去的咖啡店", { task_type: "place_search" }).requested_count, 4);
});
test("来源分级", () => {
  assert.equal(t.sourceTier("https://www.jnto.go.jp/x"), "official");
  assert.equal(t.sourceTier("https://tabelog.com/miyagi/A0401/"), "review");
  assert.equal(t.sourceTier("https://s.tabelog.com/x"), "review");
  assert.equal(t.sourceTier("https://www.yelp.com/biz/x"), "review");
  assert.equal(t.sourceTier("https://rurubu.jp/andmore/article/1"), "media");
  assert.equal(t.sourceTier("https://san-tatsu.jp/articles/1/"), "media");
  assert.equal(t.sourceTier("https://www.rikyu-gyutan.co.jp/"), "other");
  assert.equal(t.isReviewSource("https://www.google.com/search?q=x"), false, "普通搜索页不算评价来源");
  assert.equal(t.isReviewSource("https://www.google.com/maps/place/x"), true);
});
test("搜索结果汇总会屏蔽无关站点并去重", () => {
  const item = (url) => ({ url, title: "标题", content: "摘要" });
  const sources = t.collectSearchSources([{ status: "fulfilled", value: [item("https://rurubu.jp/a"), item("https://www.bilibili.com/video/1"), item("https://hk.finance.yahoo.com/q"), item("https://cn.investing.com/x"), item("https://rurubu.jp/a"), item("https://tabelog.com/b")] }, { status: "rejected", reason: new Error("x") }]);
  assert.deepEqual(sources.map((s) => s.host), ["rurubu.jp", "tabelog.com"]);
  assert.deepEqual(sources.map((s) => s.id), [0, 1]);
  assert.equal(t.collectSearchSources([{ status: "fulfilled", value: [item("https://rurubu.jp/a"), item("https://retty.me/c")] }], { skipUrls: ["https://rurubu.jp/a"] }).length, 1);
});
test("场所名称必须出现在所引用的资料里", () => {
  const sources = [{ title: "仙台の牛たん名店", snippet: "牛たん炭焼 利久 西口本店は仙台駅から徒歩5分。" }, { title: "東京カフェ特集", snippet: "渋谷のおすすめを紹介。" }];
  assert.ok(t.nameGroundedInEvidence({ name: "牛舌炭烧 利久 西口本店", local_name: "牛たん炭焼 利久 西口本店" }, [0], sources));
  assert.ok(t.nameGroundedInEvidence({ name: "利久", local_name: "利久（りきゅう）" }, [0], sources));
  assert.ok(!t.nameGroundedInEvidence({ name: "味太助 本店", local_name: "味太助 本店" }, [0], sources), "资料里没有这家店");
  assert.ok(!t.nameGroundedInEvidence({ name: "Sunny Cafe", local_name: "SUNNY CAFE" }, [1], sources), "只匹配到通用词不算");
});
test("必须匹配的条件会在完整证据里查找", () => {
  const long = "あ".repeat(300);
  const sources = [{ title: "店舗案内", snippet: `${long} 名物は牛たん定食です。` }];
  assert.ok(t.mustMatchPlace({ name: "某店", category: "" }, [0], sources, intent({}, { must_match: ["牛舌"] })), "证据在 80 字之后也要能匹配到");
  assert.ok(!t.mustMatchPlace({ name: "某店", category: "" }, [0], sources, intent({}, { must_match: ["拉面"] })));
});

// ===== 备忘收件箱 =====
const TODAY = "2026-11-15"; // 周日
const day = (text) => t.memoResolveDay(text, TODAY).dayKey;
test("日期：月/日写法", () => {
  assert.equal(day("11/20 baked 咖啡"), "2026-11-20");
  assert.equal(day("11月20日"), "2026-11-20");
  assert.equal(day("11.20"), "2026-11-20");
  assert.equal(day("2026-12-01"), "2026-12-01");
  assert.equal(day("1/3 初诣"), "2027-01-03", "已过去很久的日期按明年理解");
  assert.equal(day("11/10"), "2026-11-10", "刚过去几天的日期不跳到明年");
  assert.equal(day("13/40"), "", "不合法的日期不解析");
});
test("日期：只写几号", () => {
  assert.equal(day("20号 浅草寺"), "2026-11-20");
  assert.equal(day("3号"), "2026-12-03", "本月已过的日子按下个月");
  assert.equal(day("人均3000日元"), "", "金额不是日期");
});
test("日期：星期与相对日期", () => {
  assert.equal(day("周六 一兰"), "2026-11-21");
  assert.equal(day("星期日"), "2026-11-15", "当天也算");
  assert.equal(day("下周三"), "2026-11-18");
  assert.equal(day("下周日"), "2026-11-22");
  assert.equal(day("明天"), "2026-11-16");
  assert.equal(day("后天晚上"), "2026-11-17");
});
test("日期：行程第几天", () => {
  assert.equal(day("第2天 镰仓"), "day-2");
  assert.equal(day("第三天"), "day-3");
  assert.equal(day("Day 4"), "day-4");
  assert.equal(day("没有日期"), "");
});
test("时段只在用户写了的时候才有", () => {
  assert.equal(t.memoResolveSlot("上午 teamLab").slot, "morning");
  assert.equal(t.memoResolveSlot("晚上去人少").slot, "evening");
  assert.equal(t.memoResolveSlot("Fuglen 咖啡").slot, "any");
});
test("本地拆分：名称、特点、日期、时段", () => {
  const { items, notes } = t.memoLocalParse("11/20 Fuglen 咖啡 澳白好喝\n11/21 上午 teamLab Planets\n浅草寺，晚上去人少\n下北泽、吉祥寺\n记得买 Suica", TODAY);
  assert.deepEqual(items.map((item) => item.name), ["Fuglen 咖啡", "teamLab Planets", "浅草寺", "下北泽", "吉祥寺"]);
  assert.equal(items[0].note, "澳白好喝");
  assert.equal(items[0].dayKey, "2026-11-20");
  assert.equal(items[1].slot, "morning");
  assert.equal(items[2].note, "晚上去人少");
  assert.equal(items[3].dayKey, "");
  assert.deepEqual(notes, ["记得买 Suica"]);
});
test("本地拆分：日期或城市单独成行时作用于后面的行", () => {
  const { items } = t.memoLocalParse("周六\n一兰拉面\n中目黑\n京都：\n伏见稻荷", TODAY);
  assert.equal(items[0].dayKey, "2026-11-21");
  assert.equal(items[1].dayKey, "2026-11-21");
  assert.equal(items[2].name, "伏见稻荷");
  assert.equal(items[2].cityHint, "京都");
});
test("整理结果：只保留用户写过的地点", () => {
  const text = "11/20 Fuglen 咖啡 澳白好喝\n一兰拉面";
  const out = t.normalizeMemoItems({ items: [
    { name: "Fuglen 咖啡", note: "澳白好喝", date_text: "11/20", slot: "any", kind: "cafe", query_ja: "フグレン" },
    { name: "一兰拉面", date_text: "", slot: "weird", kind: "nonsense" },
    { name: "东京塔", date_text: "" },
    { name: "Fuglen 咖啡", date_text: "11/20" },
  ], notes: ["x"] }, text, TODAY);
  assert.deepEqual(out.items.map((item) => item.name), ["Fuglen 咖啡", "一兰拉面"]);
  assert.equal(out.dropped, 1, "模型新增的东京塔被去掉");
  assert.equal(out.items[0].dayKey, "2026-11-20");
  assert.equal(out.items[1].slot, "any");
  assert.equal(out.items[1].kind, "other");
});
test("整理结果：模型改写了写法的地点仍然保留", () => {
  const text = "想去中目黑逛逛，然后去代官山蔦屋书店，晚上去涩谷sky要提前订，baked咖啡也不错";
  const out = t.normalizeMemoItems({ items: [{ name: "代官山 茑屋书店" }, { name: "SHIBUYA SKY" }, { name: "Baked 咖啡" }, { name: "中目黑" }, { name: "晴空塔" }, { name: "渋谷スカイ" }] }, text, TODAY);
  assert.deepEqual(out.items.map((item) => item.name), ["代官山 茑屋书店", "SHIBUYA SKY", "Baked 咖啡", "中目黑", "渋谷スカイ"]);
  assert.equal(out.dropped, 1, "用户没写过的晴空塔被去掉");
});
test("整理结果：名称前的日期和时段由规则兜底", () => {
  const text = "周六 晚上 一兰拉面\n11/22 上午 筑地市场 吃早饭\n浅草寺";
  const out = t.normalizeMemoItems({ items: [{ name: "一兰拉面", date_text: "", slot: "any" }, { name: "筑地市场", date_text: "", slot: "any", note: "吃早饭" }, { name: "浅草寺", date_text: "", slot: "any" }] }, text, TODAY);
  assert.deepEqual(out.items.map((item) => [item.dayKey, item.slot]), [["2026-11-21", "evening"], ["2026-11-22", "morning"], ["", "any"]]);
});
test("整理结果：长段落里时段只认名称前紧挨的那一小句", () => {
  const text = "Day1 下午去明治神宫，然后逛表参道，晚上在新宿思出横丁吃烧鸟🍢 Day2 早起去筑地场外市场吃海鲜，之后去银座，傍晚上东京塔看夜景。";
  const parsed = { items: ["明治神宫", "表参道", "新宿思出横丁", "筑地场外市场", "银座", "东京塔"].map((name) => ({ name, slot: "afternoon", date_text: "" })) };
  const rows = Object.fromEntries(t.normalizeMemoItems(parsed, text, "2026-11-15").items.map((item) => [item.name, item]));
  assert.equal(rows["明治神宫"].slot, "afternoon");
  assert.equal(rows["表参道"].slot, "any", "模型顺延的时段不采用");
  assert.equal(rows["新宿思出横丁"].slot, "evening");
  assert.equal(rows["筑地场外市场"].slot, "morning");
  assert.equal(rows["银座"].slot, "any");
  assert.equal(rows["东京塔"].slot, "evening");
  assert.equal(rows["明治神宫"].dayKey, "day-1");
  assert.equal(rows["筑地场外市场"].dayKey, "day-2", "取离名称最近的日期，而不是段落里的第一个");
  assert.equal(rows["东京塔"].dayKey, "day-2");
});
test("整理结果：同一行的日期不顺延，单独成行的日期才顺延", () => {
  const inline = "11/20 Fuglen 咖啡 澳白好喝\n11/21 镰仓 想看海\n浅草寺 晚上去人少\n银座 muji";
  const carried = { items: ["Fuglen 咖啡", "镰仓", "浅草寺", "银座 muji"].map((name) => ({ name, date_text: name.startsWith("Fuglen") ? "11/20" : "11/21" })) };
  assert.deepEqual(t.normalizeMemoItems(carried, inline, "2026-11-15").items.map((item) => item.dayKey), ["2026-11-20", "2026-11-21", "", ""], "模型把 11/21 顺延到后两行时要纠正");
  const header = "11/22\nKOFFEE MAMEYA\n晚上 一兰拉面\n周六：\n镰仓";
  const none = { items: ["KOFFEE MAMEYA", "一兰拉面", "镰仓"].map((name) => ({ name, date_text: "" })) };
  assert.deepEqual(t.normalizeMemoItems(none, header, "2026-11-15").items.map((item) => item.dayKey), ["2026-11-22", "2026-11-22", "2026-11-21"], "单独成行的日期作用于后面的行，模型漏填也能补上");
});
test("县名展示", () => {
  assert.equal(t.displayPrefecture("東京都"), "东京都");
  assert.equal(t.displayPrefecture("京都"), "京都府");
  assert.equal(t.displayPrefecture("宮城県"), "宫城县");
  assert.equal(t.displayPrefecture("北海道"), "北海道");
  assert.equal(t.displayPrefecture("巴厘岛"), "");
});
test("核实结果：有证据才标注位置，否则原样保留", () => {
  const sources = [
    { id: 0, item: "a", title: "FUGLEN TOKYO", url: "https://tabelog.com/tokyo/x", host: "tabelog.com", snippet: "FUGLEN TOKYO（フグレン トウキョウ）は渋谷区富ヶ谷にあるカフェ。" },
    { id: 1, item: "b", title: "別の店", url: "https://example.jp/y", host: "example.jp", snippet: "まったく関係のない内容。" },
  ];
  const located = t.resolveLocatedItem({ id: "a", name: "Fuglen 咖啡", kind: "cafe" }, { found: true, in_japan: true, local_name: "FUGLEN TOKYO", prefecture: "東京都", city: "渋谷区", area: "富ヶ谷", kind: "cafe", summary: "挪威咖啡店的东京店", source_refs: [0] }, sources);
  assert.equal(located.status, "located");
  assert.equal(located.prefecture, "东京都");
  assert.equal(located.region, "关东");
  assert.equal(located.city, "涩谷区", "展示用简体写法");
  assert.equal(located.verificationStatus, "multi_source");
  assert.equal(t.resolveLocatedItem({ id: "a", name: "Fuglen 咖啡" }, { found: true, local_name: "FUGLEN TOKYO", prefecture: "东京都", source_refs: [1] }, sources).status, "unverified", "引用了别的条目的资料");
  assert.equal(t.resolveLocatedItem({ id: "b", name: "某某食堂" }, { found: true, local_name: "某某食堂", prefecture: "东京都", source_refs: [1] }, sources).status, "unverified", "资料里没有这个名称");
  assert.equal(t.resolveLocatedItem({ id: "a", name: "Fuglen 咖啡" }, { found: true, in_japan: false, source_refs: [0] }, sources).status, "outside_japan");
  assert.equal(t.resolveLocatedItem({ id: "a", name: "Fuglen 咖啡" }, { found: false, in_japan: false, source_refs: [] }, sources).status, "unverified", "没有资料时不能说它在国外");
  assert.equal(t.resolveLocatedItem({ id: "a", name: "Fuglen 咖啡" }, { found: true, chain: true, local_name: "FUGLEN", prefecture: "", source_refs: [0] }, sources).status, "chain");
  assert.equal(t.resolveLocatedItem({ id: "c", name: "没有资料的店" }, { found: true, prefecture: "东京都" }, sources).status, "unverified");
});
test("核实请求的输入校验", () => {
  assert.equal(t.validateLocateInput({ items: [{ id: "a", name: "x" }] }), null);
  assert.ok(t.validateLocateInput({ items: [] }));
  assert.ok(t.validateLocateInput({ items: Array.from({ length: 7 }, (_, i) => ({ id: `i${i}`, name: "x" })) }));
  assert.ok(t.validateLocateInput({ items: [{ id: "a", name: "x" }, { id: "a", name: "y" }] }));
});
// ---------- 阶段 2：行程与编排 ----------
const P = (id, prefecture, city, area, extra = {}) => ({ id, name: id, status: "located", prefecture, city, area, kind: "other", slot: "any", dayKey: "", ...extra });
test("行程：每天的上限按到达和离开的时段打折", () => {
  const days = t.memoTripDays({ start: "2026-11-20", days: 4, arrive: "afternoon", leave: "morning", perDay: 4 });
  assert.deepEqual(days.map((day) => [day.key, day.capacity]), [["2026-11-20", 2], ["2026-11-21", 4], ["2026-11-22", 4], ["2026-11-23", 0]]);
  assert.deepEqual(t.memoTripDays({ days: 2, arrive: "evening", leave: "evening", perDay: 3 }).map((day) => [day.key, day.capacity]), [["day-1", 1], ["day-2", 3]]);
  assert.deepEqual(t.memoTripDays({ days: 0 }), []);
  assert.equal(t.memoNormalizeTrip({ days: 99, perDay: 40, start: "2026-02-30" }).days, 0, "不合理的天数不接受");
  assert.equal(t.memoNormalizeTrip({ days: 3, start: "2026-02-30" }).start, "", "不存在的日期不接受");
});
test("行程：设了出发日期后“第 N 天”换成具体日期", () => {
  assert.equal(t.memoAlignDayKey({ start: "2026-11-20" }, "day-3"), "2026-11-22");
  assert.equal(t.memoAlignDayKey({ start: "" }, "day-3"), "day-3");
  assert.equal(t.memoAlignDayKey({ start: "2026-11-20" }, "2026-12-01"), "2026-12-01");
  assert.equal(t.memoAlignDayKey({ start: "2026-11-20" }, ""), "");
});
test("规则编排：同区同天、不同县分开、已定日期的不动、位置未知的不排", () => {
  const items = [P("a1", "东京都", "涩谷区", "原宿"), P("a2", "东京都", "涩谷区", "表参道"), P("b1", "东京都", "台东区", "浅草", { dayKey: "day-2", slot: "evening" }), P("b2", "东京都", "台东区", "上野"), P("k1", "神奈川县", "镰仓市", "长谷"), P("k2", "神奈川县", "镰仓市", "雪之下"), { id: "x", name: "一兰", status: "chain", slot: "any", dayKey: "" }];
  const days = t.memoTripDays({ days: 4, arrive: "morning", leave: "evening", perDay: 4 });
  const plan = t.memoArrangeRules(items, days);
  assert.equal(plan.assign.a1, plan.assign.a2);
  assert.equal(plan.assign.b2, "day-2", "新地点排到已有同区安排的那天");
  assert.equal(plan.assign.b1, undefined, "已定日期的不出现在改动里");
  assert.equal(plan.assign.k1, plan.assign.k2);
  assert.notEqual(plan.assign.k1, plan.assign.a1);
  assert.notEqual(plan.assign.k1, "day-2");
  assert.deepEqual(plan.left.map((entry) => entry.id), ["x"]);
  assert.equal(plan.order["day-2"].at(-1), "b1", "晚上的排在当天最后");
  assert.deepEqual(t.memoArrangeScore(items, plan.assign, days), { splitCities: 0, mixedDays: 0, farDays: 0, offStay: 0, overCapacity: 0, placed: 5 });
});
test("规则编排：排不下时不超上限，也不把同一个区拆到两天", () => {
  const items = [P("a1", "东京都", "新宿区", ""), P("a2", "东京都", "新宿区", ""), P("a3", "东京都", "新宿区", ""), P("b1", "东京都", "中央区", ""), P("b2", "东京都", "中央区", ""), P("c1", "东京都", "世田谷区", ""), P("c2", "东京都", "世田谷区", "")];
  const days = t.memoTripDays({ days: 3, arrive: "evening", leave: "afternoon", perDay: 3 });
  const plan = t.memoArrangeRules(items, days);
  const score = t.memoArrangeScore(items, plan.assign, days);
  assert.equal(score.overCapacity, 0);
  assert.equal(score.splitCities, 0);
  assert.equal(plan.assign.b1, plan.assign.b2);
  assert.equal(Object.keys(plan.assign).length + plan.left.length, items.length, "每一处要么排进去，要么说明没排");
});
test("模型编排的校验：超出余量的部分、动了已定日期、编造的 id 都不采用", () => {
  const items = [P("a1", "东京都", "涩谷区", ""), P("a2", "东京都", "涩谷区", ""), P("f1", "东京都", "台东区", "", { dayKey: "day-1", slot: "evening" }), P("f2", "东京都", "台东区", "", { dayKey: "day-1" }), { id: "x", name: "未知", status: "other", slot: "any", dayKey: "" }];
  const days = t.memoTripDays({ days: 2, arrive: "morning", leave: "evening", perDay: 3 });
  assert.deepEqual(t.normalizeArrangePlan({ days: [{ key: "day-1", order: ["a1", "a2", "f1", "f2"] }] }, items, days).assign, { a1: "day-1" }, "第 1 天只剩 1 个余量却塞了 2 处：只采用第一处");
  const plan = t.normalizeArrangePlan({ days: [{ key: "day-1", order: ["f1", "f2"], reason: "台东区" }, { key: "day-2", order: ["a1", "ghost", "a2", "f1", "x"], reason: "都在涩谷区" }, { key: "day-9", order: ["a1"] }] }, items, days);
  assert.deepEqual(plan.assign, { a1: "day-2", a2: "day-2" }, "只接受未排且已定位的条目；已定日期、位置未知、编造的 id 都忽略");
  assert.deepEqual(plan.order["day-1"], ["f2", "f1"], "晚上的仍然排在最后");
  assert.deepEqual(plan.order["day-2"], ["a1", "a2"]);
  assert.deepEqual(plan.left.map((entry) => entry.id), ["x"]);
});
test("模型把大组放到排不下的到达日时，按容量把各组重新对到合适的日子", () => {
  const items = [P("s1", "东京都", "涩谷区", ""), P("s2", "东京都", "涩谷区", ""), P("s3", "东京都", "涩谷区", ""), P("m1", "东京都", "武藏野市", ""), P("m2", "东京都", "武藏野市", ""), P("t1", "东京都", "台东区", "", { dayKey: "2026-11-21" }), P("t2", "东京都", "台东区", "")];
  const days = t.memoTripDays({ start: "2026-11-20", days: 4, arrive: "afternoon", leave: "morning", perDay: 4 });
  const plan = t.normalizeArrangePlan({ days: [{ key: "2026-11-20", order: ["s1", "s2", "s3"], reason: "都在涩谷区" }, { key: "2026-11-21", order: ["t2", "t1"], reason: "都在台东区" }, { key: "2026-11-22", order: ["m1", "m2"], reason: "都在武藏野市" }] }, items, days);
  assert.equal(plan.assign.s1, "2026-11-22", "3 处的涩谷组换到排得下的那天");
  assert.equal(plan.assign.s3, "2026-11-22");
  assert.equal(plan.assign.m1, "2026-11-20", "2 处的武藏野组换到只剩 2 个余量的到达日");
  assert.equal(plan.assign.t2, "2026-11-21", "有已定地点的那天不参与调换");
  assert.equal(plan.left.length, 0);
  assert.equal(t.memoArrangeScore(items, plan.assign, days).overCapacity, 0);
});
test("模型漏排的地点由规则补上，已排好的不动", () => {
  const items = [P("a1", "东京都", "涩谷区", ""), P("a2", "东京都", "涩谷区", ""), P("b1", "东京都", "台东区", ""), P("k1", "神奈川县", "镰仓市", "")];
  const days = t.memoTripDays({ days: 3, arrive: "morning", leave: "evening", perDay: 3 });
  const plan = t.normalizeArrangePlan({ days: [{ key: "day-1", order: ["a1"], reason: "涩谷" }, { key: "day-2", order: ["b1"], reason: "台东" }] }, items, days);
  const filled = t.fillArrangePlan(plan, items, days);
  assert.equal(filled.assign.a1, "day-1");
  assert.equal(filled.assign.a2, "day-1", "补进同一个区所在的那天");
  assert.equal(filled.assign.b1, "day-2");
  assert.equal(filled.assign.k1, "day-3", "另一个县补到空着的那天");
  assert.deepEqual(filled.order["day-1"], ["a1", "a2"]);
  assert.equal(filled.left.length, 0);
});
test("编排请求的输入校验", () => {
  assert.equal(t.validateArrangeInput({ trip: { days: 3 }, items: [{ id: "a", name: "某处" }] }), null);
  assert.ok(t.validateArrangeInput({ trip: {}, items: [{ id: "a", name: "某处" }] }), "没设天数");
  assert.ok(t.validateArrangeInput({ trip: { days: 3 }, items: [] }));
  assert.ok(t.validateArrangeInput({ trip: { days: 3 }, items: Array.from({ length: 81 }, (_, i) => ({ id: `i${i}`, name: "x" })) }));
  const normalized = t.normalizeArrangeItems([{ id: "a", name: "某处", status: "located", prefecture: "火星县", city: "x", dayKey: "day-2" }, { id: "a", name: "重复" }], { start: "2026-11-20" });
  assert.equal(normalized.length, 1);
  assert.equal(normalized[0].status, "other", "不是日本的县就当作位置未知");
  assert.equal(normalized[0].dayKey, "2026-11-21");
});
test("粘贴的链接不当作地点", () => {
  const parsed = t.memoLocalParse("福冈 烧鸟 无敌好吃\nhttps://maps.app.goo.gl/tg2GYf4QttQPgfwd9?g_st=ic\n博多站 兑换 JR Pass http://xhslink.com/a/AbC123", "2026-11-19");
  assert.ok(parsed.items.every((item) => !/https?|goo\.gl|xhslink/.test(`${item.name} ${item.note}`)), JSON.stringify(parsed.items));
  assert.equal(parsed.items.length, 2);
  assert.equal(t.memoStripLinks("https://maps.app.goo.gl/x?g_st=ic").trim(), "");
  assert.equal(t.memoStripLinks("看这家（https://a.com/b）不错").replace(/\s+/g, ""), "看这家（）不错");
});
test("县的远近：同县 0、相邻 1、隔一个县 2，更远不算近", () => {
  assert.equal(t.memoPrefDistance("东京都", "东京"), 0);
  assert.equal(t.memoPrefDistance("东京都", "神奈川县"), 1);
  assert.equal(t.memoPrefDistance("东京都", "静冈县"), 2);
  assert.equal(t.memoPrefDistance("福冈县", "鹿儿岛县"), 2);
  assert.equal(t.memoPrefDistance("京都府", "奈良县"), 1);
  assert.equal(t.memoPrefDistance("大阪府", "神奈川县"), Infinity);
  assert.equal(t.memoPrefDistance("北海道", "青森县"), Infinity, "北海道和青森虽有隧道，但不算相邻");
  assert.equal(t.memoPrefDistance("火星县", "东京都"), Infinity);
});
test("住宿城市：城市名认出所在的县，认不出的留空", () => {
  assert.equal(t.memoStayPrefecture("博多"), "福冈");
  assert.equal(t.memoStayPrefecture("別府"), "大分", "日文写法也认");
  assert.equal(t.memoStayPrefecture("京都市"), "京都");
  assert.equal(t.memoStayPrefecture("新宿站"), "东京");
  assert.equal(t.memoStayPrefecture("东京都"), "东京");
  assert.equal(t.memoStayPrefecture("长崎"), "长崎");
  assert.equal(t.memoStayPrefecture("钏路"), "北海道");
  assert.equal(t.memoStayPrefecture("某个小村"), "");
});
test("行程：每晚住哪，空着沿用前一晚；换城市那天两处都算", () => {
  const trip = { days: 5, stays: ["东京", "", "京都"] };
  assert.deepEqual(t.memoNights(t.memoNormalizeTrip(trip)), ["东京", "东京", "京都", "京都"]);
  assert.deepEqual(t.memoTripDays(trip).map((day) => day.stay), [["东京"], ["东京"], ["东京", "京都"], ["京都"], ["京都"]]);
  assert.deepEqual(t.memoTripDays({ days: 3 }).map((day) => day.stay), [[], [], []], "不写就不限制");
});
test("规则编排：写了住哪，地点排到住处附近的日子", () => {
  const items = [P("t1", "东京都", "涩谷区", "原宿"), P("t2", "东京都", "涩谷区", "表参道"), P("k1", "京都府", "京都市", "祇园"), P("k2", "京都府", "京都市", "清水寺"), P("o1", "大阪府", "大阪市", "难波")];
  // 第 1 晚住京都，第 2 晚起住东京：第 2 天是换城市的日子，第 3、4 天整天在东京。
  const days = t.memoTripDays({ days: 4, arrive: "morning", leave: "evening", perDay: 3, stays: ["京都", "东京", ""] });
  const plan = t.memoArrangeRules(items, days);
  assert.ok(["day-1", "day-2"].includes(plan.assign.k1), JSON.stringify(plan.assign));
  assert.equal(plan.assign.k1, plan.assign.k2);
  assert.ok(["day-1", "day-2"].includes(plan.assign.o1), "大阪离京都近，排在住京都的日子");
  assert.ok(["day-3", "day-4"].includes(plan.assign.t1), "整天在东京的日子优先于换城市那天");
  assert.equal(plan.assign.t1, plan.assign.t2);
  const far = t.memoArrangeRules([P("h1", "北海道", "札幌市", "")], days);
  assert.deepEqual(far.assign, {});
  assert.match(far.left[0].reason, /离这几天住的地方都比较远/);
});
test("规则编排：不把相距远的县排进同一天，宁可不排", () => {
  // 示例备忘里实测出现过：大阪的梅田被排进已有镰仓的那天。
  const items = [P("km", "神奈川县", "镰仓市", "", { dayKey: "day-1" }), P("tk", "东京都", "涩谷区", "", { dayKey: "day-2" }), P("um", "大阪府", "大阪市", "梅田"), P("ys", "神奈川县", "横滨市", "")];
  const days = t.memoTripDays({ days: 2, arrive: "morning", leave: "evening", perDay: 4 });
  const plan = t.memoArrangeRules(items, days);
  assert.equal(plan.assign.um, undefined, "大阪和镰仓、涩谷都不相邻");
  assert.match(plan.left.find((entry) => entry.id === "um").reason, /离它较远/);
  assert.ok(plan.assign.ys, "横滨和镰仓、东京都相邻，可以排");
  assert.equal(t.memoArrangeScore(items, plan.assign, days).farDays, 0);
  assert.equal(t.memoArrangeScore(items, { um: "day-1" }, days).farDays, 1, "打分能认出这种排法");
});
test("京都、大阪按片区分组，其他城市不变", () => {
  const key = (city, area, name = "x") => t.memoCityKey({ prefecture: "京都府", city, area, name });
  assert.notEqual(key("京都市", "伏见稻荷"), key("京都市", "岚山"));
  assert.equal(key("京都市", "祇园"), key("京都市", "清水寺"));
  assert.equal(key("京都市", "", "% Arabica 岚山"), key("京都市", "嵯峨野"), "街区没写时看地点名");
  assert.equal(key("京都市", "某个没收录的地方"), "京都府|京都", "认不出片区的按整个市算");
  assert.notEqual(t.memoCityKey({ prefecture: "大阪府", city: "大阪市", area: "梅田" }), t.memoCityKey({ prefecture: "大阪府", city: "大阪市", area: "难波" }));
  assert.equal(t.memoCityKey({ prefecture: "东京都", city: "涩谷区", area: "原宿" }), "东京都|涩谷");
  assert.equal(t.memoCityKey({ prefecture: "北海道", city: "小樽" }), t.memoCityKey({ prefecture: "北海道", city: "小樽市" }), "按文字定到的“小樽”和查到的“小樽市”算同一处");
});
test("模型编排的校验：排到离住处远的日子、和当天其他县不相邻的，都不采用", () => {
  const items = [P("t1", "东京都", "涩谷区", ""), P("k1", "京都府", "京都市", "祇园"), P("km", "神奈川县", "镰仓市", "", { dayKey: "day-3" }), P("o1", "大阪府", "大阪市", "难波")];
  const days = t.memoTripDays({ days: 3, arrive: "morning", leave: "evening", perDay: 4, stays: ["东京", "东京"] });
  const plan = t.normalizeArrangePlan({ days: [{ key: "day-1", order: ["t1", "k1"], reason: "x" }, { key: "day-3", order: ["km", "o1"], reason: "y" }] }, items, days);
  assert.deepEqual(plan.assign, { t1: "day-1" }, "京都排在住东京的日子、大阪和镰仓同一天，都不采用");
  assert.notEqual(plan.reasons["day-1"], "x", "组被截短后，理由按实际内容重新生成");
  assert.deepEqual(plan.left.map((entry) => entry.id).sort(), ["k1", "o1"]);
});
// 仿照小红书多日攻略的写法（自己写的示例，不是原帖）：标题、Day 小标题、→ 路线、Tips、话题标签。
const XHS_POST = `北海道四天｜冬季雪景之旅❄️附攻略
时间紧张的可以参考

Day1️⃣ 札幌城市漫步
东京早班机飞新千岁，直奔札幌
🚶‍♀️路线：札幌站→时计台→大通公园→电视塔（夜景机位）
🍴美食：狸小路「某某鲜鱼店」海鲜丼

Day2️⃣ 小樽运河
🚊JR至小樽，八音盒博物馆→小樽运河→天狗山（缆车看日落）

Day 3 函馆夜景
金森红砖仓库→八幡坂（看海）→函馆山
📌Tips：五稜郭附近有大型无印良品。

第4天 返程
上午五稜郭塔，晚班机回东京

🌟冬季必备：保暖衣物+冰爪
[#北海道攻略](https://www.xiaohongshu.com/search_result?keyword=%25E5%258C%2597&type=54) [#札幌](https://www.xiaohongshu.com/search_result?keyword=%25E6%259C%25AD&type=54)`;

test("小红书攻略：Day 小标题认成第几天，只认行首", () => {
  assert.equal(t.memoDayHeading("Day1️⃣ 札幌城市漫步", "2026-11-19"), "day-1");
  assert.equal(t.memoDayHeading("Day 3 函馆夜景", "2026-11-19"), "day-3");
  assert.equal(t.memoDayHeading("第4天 返程", "2026-11-19"), "day-4");
  assert.equal(t.memoDayHeading("📅 D2：小樽", "2026-11-19"), "day-2");
  assert.equal(t.memoDayHeading("11/21 镰仓", "2026-11-19"), "", "写在地点旁边的日期不是小标题");
  assert.equal(t.memoDayHeading("Dior 2 号店", "2026-11-19"), "");
});
test("小红书攻略：模型认出的地点按所在的 Day 小标题定日期", () => {
  const parsed = { items: ["札幌站", "时计台", "电视塔", "小樽运河", "天狗山", "金森红砖仓库", "函馆山", "五稜郭塔"].map((name) => ({ name, note: "", date_text: "", kind: "attraction" })) };
  const days = Object.fromEntries(t.normalizeMemoItems(parsed, XHS_POST, "2026-11-19").items.map((item) => [item.name, item.dayKey]));
  assert.deepEqual(days, { 札幌站: "day-1", 时计台: "day-1", 电视塔: "day-1", 小樽运河: "day-2", 天狗山: "day-2", 金森红砖仓库: "day-3", 函馆山: "day-3", 五稜郭塔: "day-4" });
});
test("小红书攻略：链接去掉后保留话题文字；本地规则也能按 Day 拆", () => {
  assert.equal(t.memoStripLinks("[#札幌](https://www.xiaohongshu.com/search_result?keyword=a&type=54)").trim(), "#札幌");
  const parsed = t.memoLocalParse(XHS_POST, "2026-11-19");
  const byName = Object.fromEntries(parsed.items.map((item) => [item.name, item]));
  for (const name of ["札幌站", "时计台", "大通公园", "电视塔", "八音盒博物馆", "小樽运河", "金森红砖仓库", "八幡坂", "函馆山"]) assert.ok(byName[name], `本地规则应拆出“${name}”：${parsed.items.map((item) => item.name).join("、")}`);
  assert.equal(byName["时计台"].dayKey, "day-1");
  assert.equal(byName["小樽运河"].dayKey, "day-2");
  assert.equal(byName["函馆山"].dayKey, "day-3");
  assert.equal(byName["电视塔"].note, "夜景机位", "括号里的话当作特点");
  assert.ok(parsed.items.every((item) => !/^#|Day|❄|🚶|📌|Tips|北海道四天/.test(item.name)), `不应出现标题、小标题、话题标签或表情：${parsed.items.map((item) => item.name).join("、")}`);
  assert.ok(parsed.notes.some((note) => note.startsWith("Tips")), "Tips 归到其他备忘");
  assert.equal(t.MEMO_MAX_ITEMS, 30);
});
test("城市提示必须出现在用户的文字里，模型补的不算", () => {
  const parsed = { items: [{ name: "Fuglen 咖啡", city_hint: "东京" }, { name: "小樽运河", city_hint: "小樽" }] };
  const items = t.normalizeMemoItems(parsed, "Fuglen 咖啡 澳白好喝\n小樽：小樽运河", "2026-11-27").items;
  assert.equal(items[0].cityHint, "", "原文没写东京，不能当城市");
  assert.equal(items[1].cityHint, "小樽");
});
test("在文字里找已知地名；按文字定到城市的规则", () => {
  assert.equal(t.memoFindPlaceIn("Day3️⃣ 小樽雪海列车+天狗山日落"), "小樽");
  assert.equal(t.memoFindPlaceIn("东京都内一日游"), "东京", "不会把“东京都”认成“京都”");
  assert.equal(t.memoFindPlaceIn("随便逛逛"), "");
  const city = (extra) => t.memoCityLevel({ id: "a", name: "某处", kind: "other", cityHint: "", ...extra });
  assert.deepEqual([city({ cityHint: "小樽" }).prefecture, city({ cityHint: "小樽" }).city], ["北海道", "小樽"]);
  assert.deepEqual([city({ name: "下北泽" }).prefecture, city({ name: "下北泽" }).city], ["东京都", "下北泽"], "地点名本身就是街区");
  assert.equal(city({ cityHint: "某个小村" }), null, "认不出的城市照常联网查");
  assert.equal(city({ name: "Fuglen 咖啡" }), null);
  assert.equal(city({ cityHint: "小樽", precise: true }), null, "要精确位置时不走这条路");
  assert.equal(city({ cityHint: "北海道" }).city, "", "只写了县的，只定到县");
});
test("本地规则：Day 小标题里的城市作为下面各行的城市", () => {
  const items = t.memoLocalParse("Day1 札幌漫步\n时计台→大通公园\nDay2 小樽运河一日\n八音盒博物馆→北一硝子", "2026-11-27").items;
  assert.deepEqual(items.map((item) => [item.name, item.cityHint]), [["时计台", "札幌"], ["大通公园", "札幌"], ["八音盒博物馆", "小樽"], ["北一硝子", "小樽"]]);
});
test("小红书攻略：小标题前带编号或看不见的字符，照样认出第几天", () => {
  // 2026-11-27 实测：京都攻略的“- Day 2”前带零宽空格时，只有写在小标题行里的地点有日期。
  const post = "Day 1: 抵达京都\n先去 锦市场 逛逛\n\n- \u200bDay 2: 东山经典巡礼\n早起前往清水寺\n\n3. Day 3: 岚山\n天龙寺和渡月桥\n\n- Day 4: 伏见稻荷与京都塔\n上午去伏见稻荷大社，下午逛京都塔";
  const parsed = { items: ["锦市场", "清水寺", "天龙寺", "渡月桥", "伏见稻荷大社", "京都塔"].map((name) => ({ name, date_text: "" })) };
  const days = Object.fromEntries(t.normalizeMemoItems(parsed, post, "2026-11-27").items.map((item) => [item.name, item.dayKey]));
  assert.deepEqual(days, { 锦市场: "day-1", 清水寺: "day-2", 天龙寺: "day-3", 渡月桥: "day-3", 伏见稻荷大社: "day-4", 京都塔: "day-4" });
  assert.equal(t.memoDayHeading("- \u200bDay 2: 东山", "2026-11-27"), "day-2");
  assert.equal(t.memoDayHeading("3. Day 3: 岚山", "2026-11-27"), "day-3");
  assert.equal(t.memoDayHeading("11/21 镰仓", "2026-11-27"), "", "普通日期行仍然不算小标题");
  const local = t.memoLocalParse("- \u200bDay 2: 东山\n清水寺→八坂神社", "2026-11-27").items;
  assert.deepEqual(local.map((item) => item.dayKey), ["day-2", "day-2"], "本地规则兜底也认");
});
test("其他备忘：只留有用的；从叙述里总结的提醒必须出自原句，不得编造", () => {
  const post = "Day 6 大阪\n转到大阪的民宿，方便次日游览神户。傍晚时分，神社亮灯，氛围感绝佳。\n最后一日奔赴大阪关西机场，当然还少不了经典的南海线人身事故，还好当天没有其他安排，最后还是按时抵达机场，还来得及在免税店买买买\n记得带伞";
  const notes = t.normalizeMemoNotes([
    { text: "南海线可能因事故延误，去机场留足时间", kind: "tip", source: "最后一日奔赴大阪关西机场，当然还少不了经典的南海线人身事故，还好当天没有其他安排" },
    { text: "改住大阪的民宿，方便去神户", kind: "stay", source: "转到大阪的民宿，方便次日游览神户。" },
    { text: "带伞", kind: "prepare", source: "记得带伞" },
    { text: "神社亮灯很美", kind: "narrative", source: "傍晚时分，神社亮灯，氛围感绝佳。" },
    { text: "去机场提前2小时出发", kind: "tip", source: "最后一日奔赴大阪关西机场" },
    { text: "记得带护照", kind: "prepare", source: "氛围感绝佳" },
    { text: "京都站坐新干线", kind: "transport", source: "从京都站搭乘新干线前往东京" },
    "冬季必备：冰爪",
  ], post);
  assert.deepEqual(notes.map((note) => [note.kind, note.text]), [["tip", "南海线可能因事故延误，去机场留足时间"], ["stay", "改住大阪的民宿，方便去神户"], ["prepare", "带伞"]],
    "叙述类型不要；数字原文没有的不要；和原句说的不是一件事的不要；原句不在用户文字里的不要");
  assert.equal(notes[0].source.includes("南海线人身事故"), true, "保留原句，页面上可以看原文");
});
test("其他备忘挂到对应的那一天或那个地点；英文词也只能来自原句", () => {
  // “记得带伞”写在所有 Day 之前，不属于哪一天；写在某个 Day 下面的会算进那一天（和地点定日期同一套规则）。
  const post = "记得带伞\n\nDay 5 京都 → 大阪\n下午转到大阪的民宿，方便次日游览神户。\n\n- \u200bDay 6 神户\n坐阪急电车去神户，涩谷SKY 要提前预约\n\nDay 7 返程\n最后一日奔赴大阪关西机场，当然还少不了经典的南海线人身事故";
  const notes = t.normalizeMemoNotes([
    { text: "改住大阪的民宿，方便去神户", kind: "stay", source: "下午转到大阪的民宿，方便次日游览神户。" },
    { text: "坐阪急电车去神户", kind: "transport", source: "坐阪急电车去神户" },
    { text: "涩谷SKY 要提前预约", kind: "booking", source: "涩谷SKY 要提前预约", place: "涩谷sky" },
    { text: "提前预约门票", kind: "booking", source: "涩谷SKY 要提前预约", place: "东京塔" },
    { text: "南海线可能因事故延误，去机场留足时间", kind: "tip", source: "最后一日奔赴大阪关西机场，当然还少不了经典的南海线人身事故" },
    { text: "带伞", kind: "prepare", source: "记得带伞" },
    { text: "大阪→神户：乘JR", kind: "transport", source: "下午转到大阪的民宿，方便次日游览神户。" },
  ], post.replace(/\u200b/g, ""), "2026-11-27", ["涩谷SKY", "南京町"]);
  assert.deepEqual(notes.map((note) => [note.text, note.dayKey, note.place]), [
    ["改住大阪的民宿，方便去神户", "day-5", ""],
    ["坐阪急电车去神户", "day-6", ""],
    ["涩谷SKY 要提前预约", "", "涩谷SKY"],
    ["提前预约门票", "day-6", ""],
    ["南海线可能因事故延误，去机场留足时间", "day-7", ""],
    ["带伞", "", ""],
  ], "地点名不在这次认出的地点里就按天挂；原句没写 JR 的不要");
});
test("每晚住哪：写“未定”打断沿用，后面空着的也算未定，编排不按住处限制", () => {
  const trip = t.memoNormalizeTrip({ days: 7, stays: ["京都", "", "", "未定", "", "长野市"] });
  assert.deepEqual(t.memoNights(trip), ["京都", "京都", "京都", "", "", "长野市"]);
  const days = t.memoTripDays(trip);
  assert.deepEqual(days.map((day) => day.stay), [["京都"], ["京都"], ["京都"], ["京都"], [], ["长野市"], ["长野市"]]);
  assert.ok(t.memoStayUndecided("待定") && t.memoStayUndecided(" ？ ") && !t.memoStayUndecided("京都"));
  // 未定的那几天，名古屋的地点也能排进去
  const plan = t.memoArrangeRules([P("n1", "爱知县", "名古屋市", "荣")], days);
  assert.equal(plan.assign.n1, days[4].key);
});
test("备份：导出再导入原样恢复；不是 TABI 的备份不接受；资料来源只留网页链接", () => {
  const state = { items: [{ id: "a", name: "清水寺", dayKey: "day-2", status: "located", prefecture: "京都府", city: "京都", sources: [{ title: "官网", url: "https://example.jp" }], tips: [{ id: "t", text: "早去人少", kind: "tip" }] }], notes: [{ id: "n", text: "关西机场→京都站：Haruka", kind: "transport", source: "", dayKey: "day-1" }], trip: { start: "2026-12-10", days: 10, stays: ["京都", "", "", "未定"] } };
  const restored = t.memoParseBackup(t.memoBackupText(state));
  assert.equal(restored.items[0].name, "清水寺");
  assert.equal(restored.items[0].tips[0].text, "早去人少");
  assert.equal(restored.notes[0].dayKey, "day-1");
  assert.deepEqual(restored.trip.stays, ["京都", "", "", "未定"]);
  assert.ok(t.memoParseBackup("随便一段文字").error);
  assert.ok(t.memoParseBackup(JSON.stringify({ app: "other", items: [] })).error);
  const tampered = t.memoParseBackup(JSON.stringify({ app: "tabi-memo", items: [{ id: "x", name: "某处", sources: [{ title: "坏链接", url: "javascript:alert(1)" }], evil: { nested: true } }] }));
  assert.deepEqual(tampered.items[0].sources, [], "javascript: 链接被丢掉");
  assert.equal(tampered.items[0].evil, undefined, "不认识的嵌套字段被丢掉");
});
// 京都红叶攻略的写法：开头几行是连着的日程清单，后面是红榜和建议。
const KYOTO_POST = `京都红叶很美是真的，我的五天行程只有23号一天是完全晴朗
Day1☀️: 高雄三寺+常寂光寺/宝筐院/大河内庄园
Day2🌧️: 西芳寺
Day3☁️: 东福寺+永观堂/天授庵/南禅寺+醍醐寺夜枫
\t
红榜🌹
隔壁荣摄院也可看，小小一个，红叶掩映佛像；整体建议搭配哲学之道+银阁寺。
实测下午一点半以后，山里的叶子就照不到阳光了`;
test("连着的日程清单：每个小标题只管自己那一行，清单后面的红榜不算最后那天", () => {
  const lines = KYOTO_POST.split(/\n+/);
  assert.ok(t.memoCompactHeading(lines, 1, "2026-12-03"));
  const parsed = { items: [{ name: "西芳寺" }, { name: "东福寺" }, { name: "荣摄院", note: "小小一个，红叶掩映佛像" }, { name: "哲学之道" }], notes: [{ text: "下午一点半后山里照不到阳光", kind: "tip", source: "实测下午一点半以后，山里的叶子就照不到阳光了" }] };
  const result = t.normalizeMemoItems(parsed, KYOTO_POST, "2026-12-03");
  const day = Object.fromEntries(result.items.map((item) => [item.name, item.dayKey]));
  assert.equal(day["西芳寺"], "day-2");
  assert.equal(day["东福寺"], "day-3");
  assert.equal(day["荣摄院"], "", "红榜里的地点不算第 3 天");
  assert.equal(day["哲学之道"], "");
  assert.equal(result.notes[0].dayKey, "", "红榜后面的建议也不挂到第 3 天");
  // 不联网的拆分：清单里的地点按各自那天记下，括号外的“夜枫”这类写法照样拆
  const local = t.memoLocalParse(KYOTO_POST, "2026-12-03").items;
  const localDay = Object.fromEntries(local.map((item) => [item.name, item.dayKey]));
  assert.equal(localDay["高雄三寺"], "day-1");
  assert.equal(localDay["大河内庄园"], "day-1");
  assert.equal(localDay["西芳寺"], "day-2");
  assert.equal(localDay["天授庵"], "day-3");
  assert.ok(local.filter((item) => item.dayKey === "day-3").length <= 5, "红榜里的句子不算第 3 天");
});
test("分段写的攻略：Day 小标题对下面各段仍然有效", () => {
  const text = "Day1｜住在户隐中社附近（横仓旅馆）\n【长野站 → 户隐中社】\n⸻\nDay2｜户隐神社（奥社路线）\n早上 8:00 出发\n⸻\n下午｜地狱谷雪猴公园\n公园 16:00 关门";
  const result = t.normalizeMemoItems({ items: [{ name: "横仓旅馆" }, { name: "户隐神社" }, { name: "地狱谷雪猴公园" }] }, text, "2026-12-03");
  assert.deepEqual(result.items.map((item) => item.dayKey), ["day-1", "day-2", "day-2"]);
});
test("换乘、集合用的点（某个出口、入口、出租车站、售票处）不当作地点；车站本身保留", () => {
  const text = "长野站午饭\n从长野站东口出去\n中社附近出租车站 → 奥社入口\n一楼 Bus Information 有售票机器\n户隐神社";
  const result = t.normalizeMemoItems({ items: ["长野站", "长野站东口", "中社附近出租车站", "奥社入口", "Bus Information", "户隐神社"].map((name) => ({ name })) }, text, "2026-12-03");
  assert.deepEqual(result.items.map((item) => item.name), ["长野站", "户隐神社"]);
});
test("日文写法的寺名能对上：栄摂院 = 荣摄院", () => {
  assert.equal(t.KANJI_MAP.get("栄"), "荣");
  assert.equal(t.KANJI_MAP.get("摂"), "摄");
});
test("第几天：day-N 和具体日期都能换算成行程里的第几天", () => {
  assert.equal(t.memoDayIndex({}, "day-3"), 3);
  assert.equal(t.memoDayIndex({ start: "2026-12-10" }, "2026-12-12"), 3);
  assert.equal(t.memoDayIndex({ start: "2026-12-10" }, "2026-12-01"), 0);
  assert.equal(t.memoDayIndex({}, ""), 0);
});
// 攻略里的同一天是一组：group 相同、dayKey 相同。
const G = (id, prefecture, city, dayKey, group, extra = {}) => P(id, prefecture, city, "", { dayKey, group, ...extra });
test("攻略整组挪：和住处对得上就不动；对不上就整组挪到住处附近的日子，不拆开", () => {
  const trip = { start: "2026-12-10", days: 8, perDay: 4, stays: ["京都", "", "", "名古屋", "长野市", "", "东京"] };
  const days = t.memoTripDays(trip);
  const key = (n) => days[n - 1].key;
  const items = [
    G("k1", "京都府", "京都市", key(1), "a-01"), G("k2", "京都府", "京都市", key(1), "a-01"),
    G("k3", "京都府", "京都市", key(2), "a-02"),
    // 京都那篇的第 5 天落在了“名古屋→长野”那天：离住处远，要挪
    G("k5", "京都府", "京都市", key(5), "a-05"), G("k6", "京都府", "京都市", key(5), "a-05"),
    // 长野那篇被接在后面，落在了第 8 天（住东京）：要挪到住长野的日子
    G("n1", "长野县", "长野市", key(8), "b-01"), G("n2", "长野县", "长野市", key(8), "b-01"),
    // 用户自己定的日子，不动
    P("own", "京都府", "京都市", "", { dayKey: key(3) }),
  ];
  const result = t.memoPlaceGroups(items, days);
  assert.equal(result.moves.k1, undefined, "原来那天合适的不动");
  assert.equal(result.moves.own, undefined);
  assert.equal(result.moves.k5, result.moves.k6, "同一组一起挪");
  assert.ok([key(2), key(3), key(4)].includes(result.moves.k5), `京都那组挪到住京都的日子：${result.moves.k5}`);
  assert.equal(result.moves.n1, key(6), "长野那组挪到住长野的那天");
  assert.equal(result.moves.n2, key(6));
});
test("攻略整组挪：住处附近没地方时整组放回未排，不拆开单独排", () => {
  const days = t.memoTripDays({ days: 3, perDay: 4, stays: ["京都", "京都"] });
  const items = [
    G("k1", "京都府", "京都市", "day-1", "a-01"),
    G("n1", "长野县", "长野市", "day-1", "b-01"), G("n2", "长野县", "长野市", "day-1", "b-01"),
  ];
  const plan = t.memoArrangeLocal(items, days);
  assert.equal(plan.moves.k1, undefined);
  assert.equal(plan.moves.n1, "", "离京都远，整组放回未排");
  assert.equal(plan.moves.n2, "");
  assert.equal(plan.assign.n1, undefined, "不再被拆开单独排");
  assert.match(plan.left.find((entry) => entry.id === "n1").reason, /整组/);
});
test("攻略整组挪：没写住哪时不乱动；撞在同一天的另一组挪到空着的日子", () => {
  const days = t.memoTripDays({ days: 4, perDay: 4 });
  const items = [
    G("k1", "京都府", "京都市", "day-1", "a-01"), G("k2", "京都府", "京都市", "day-2", "a-02"),
    G("n1", "长野县", "长野市", "day-1", "b-01"),
  ];
  const plan = t.memoArrangeLocal(items, days);
  assert.deepEqual(Object.keys(plan.moves), ["n1"]);
  assert.equal(plan.moves.n1, "day-3", "第 2 天是京都，长野挪到空着的第 3 天");
  assert.ok(plan.order["day-3"].includes("n1"), "挪到的那天出现在预览里");
});
test("攻略整组挪：作者一天去 5 处，空着的整天可以一起放，不按每天上限拆开", () => {
  const days = t.memoTripDays({ days: 2, perDay: 4, arrive: "afternoon" });
  const items = ["a", "b", "c", "d", "e"].map((id) => G(id, "京都府", "京都市", "day-1", "a-01"));
  const result = t.memoPlaceGroups(items, days);
  assert.ok(Object.values(result.moves).every((key) => key === "day-2"), "到达日放不下，整组挪到第 2 天");
  assert.equal(result.left.length, 0);
});
test("备份：攻略那一天的备忘保留所属的组", () => {
  const restored = t.memoParseBackup(t.memoBackupText({ items: [], notes: [{ id: "n", text: "末班车 14:20", kind: "transport", dayKey: "day-6", group: "b-01" }], trip: {} }));
  assert.equal(restored.notes[0].group, "b-01");
});
test("换住处那天只排两头附近的：从名古屋去长野那天不排京都", () => {
  const days = t.memoTripDays({ days: 4, perDay: 4, stays: ["京都", "名古屋", "长野市"] });
  // 第 2 天 京都→名古屋，第 3 天 名古屋→长野市
  const plan = t.memoArrangeRules([P("k", "京都府", "京都市", ""), P("k2", "京都府", "京都市", "")], days.map((day) => (day.index === 1 ? { ...day, capacity: 0 } : day)));
  assert.equal(plan.assign.k, days[1].key, "京都→名古屋那天可以排京都");
  const only = t.memoArrangeRules([P("x", "京都府", "京都市", "")], days.filter((day) => day.index === 3));
  assert.equal(only.assign.x, undefined, "名古屋→长野市那天不排京都");
});
test("模型对没有新排入的那天写的理由不用，按实际内容说明", () => {
  const days = t.memoTripDays({ days: 2, perDay: 4, arrive: "morning", leave: "evening" });
  const items = [P("a", "长野县", "长野市", "户隐", { dayKey: "day-1" }), P("b", "长野县", "长野市", "", {})];
  const plan = t.normalizeArrangePlan({ days: [{ key: "day-1", order: ["a"], reason: "长野站到户隐中社都在户隐一带。" }, { key: "day-2", order: ["b"], reason: "在长野市。" }] }, items, days);
  assert.equal(plan.reasons["day-1"], "在长野市。", "第 1 天没有新排入，用代码生成的说明");
  assert.equal(plan.reasons["day-2"], "在长野市。");
});
test("模型写的说明里出现字段名（free、fixed）时不用，改用正常的说法", () => {
  const days = t.memoTripDays({ days: 1, perDay: 1, arrive: "morning", leave: "evening" });
  const items = [P("a", "京都府", "京都市", ""), P("b", "京都府", "京都市", "")];
  const plan = t.normalizeArrangePlan({ days: [{ key: "day-1", order: ["a"], reason: "a 在京都，fixed 为空" }], unassigned: [{ id: "b", reason: "岚山在京都府，但京都各天 free 已满，排不下。" }] }, items, days);
  assert.equal(plan.reasons["day-1"], "在京都市。");
  assert.equal(plan.left[0].reason, "这几天排不下了，先留在“还没排日期”。");
  const ok = t.normalizeArrangePlan({ days: [], unassigned: [{ id: "b", reason: "京都那几天已经排满了。" }] }, items, days);
  assert.equal(ok.left.find((entry) => entry.id === "b").reason, "京都那几天已经排满了。", "正常的说明照用");
});
console.log(`Backend unit tests passed (${count})`);
