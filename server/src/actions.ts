import {
  defineAction,
  refreshData,
  refreshStatus,
  refreshStatusSchema,
  z,
  type ActionsModule,
  type Ctx,
} from "@hatch/space-sdk";
import { desc, eq } from "drizzle-orm";
import * as schema from "./schema";
import type { Category, Grade, Scope, VerifyLevel } from "./schema";

const REFRESH_KEY = "deals";
const TZ = "Asia/Shanghai";

const CATEGORY_LABELS: Record<Category, string> = {
  shopping: "购物",
  ai: "AI",
  vip: "VIP",
  life: "生活",
  bank: "银行",
  game: "游戏",
  travel: "出行",
};

function shanghaiToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function shanghaiDateOf(ms: number): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(ms));
}

function cnDate(iso: string): string {
  const [y = "", m = "", d = ""] = iso.split("-");
  return `${y}年${Number(m)}月${Number(d)}日`;
}

const dealSchema = z.object({
  id: z.number(),
  category: z.enum(schema.CATEGORIES),
  platform: z.string(),
  title: z.string(),
  detail: z.string(),
  valueLabel: z.string(),
  claimMethod: z.string(),
  code: z.string().nullable(),
  condition: z.string(),
  sourceUrl: z.string(),
  sourceName: z.string(),
  verified: z.boolean(),
  isHot: z.boolean(),
  isPermanent: z.boolean(),
  expiresOn: z.string().nullable(),
  expiresAt: z.string().nullable(),
  expired: z.boolean(),
  origin: z.enum(["search", "manual"]),
  isFavorite: z.boolean(),
  isClaimed: z.boolean(),
  grade: z.enum(schema.GRADES),
  region: z.string(),
  verifyLevel: z.enum(schema.VERIFY_LEVELS),
  imageUrl: z.string(),
  isStudent: z.boolean(),
  sourceCount: z.number(),
  firstSeenAt: z.string(),
  lastSeenAt: z.string(),
  updatedAt: z.string(),
});

type DealRow = typeof schema.deals.$inferSelect;

async function toDeal(ctx: Ctx, row: DealRow): Promise<z.infer<typeof dealSchema>> {
  let imageUrl = "";
  if (row.imageBlobKey) {
    try {
      imageUrl = await ctx.blobs.getUrl(row.imageBlobKey);
    } catch {
      imageUrl = "";
    }
  }
  return {
    id: row.id,
    category: row.category,
    platform: row.platform,
    title: row.title,
    detail: row.detail,
    valueLabel: row.valueLabel,
    claimMethod: row.claimMethod,
    code: row.code,
    condition: row.condition,
    sourceUrl: row.sourceUrl,
    sourceName: row.sourceName,
    verified: row.verified,
    isHot: row.isHot,
    isPermanent: row.isPermanent,
    expiresOn: row.expiresOn,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    expired: row.expired,
    origin: row.origin,
    isFavorite: row.isFavorite,
    isClaimed: row.isClaimed,
    grade: row.grade,
    region: row.region,
    verifyLevel: row.verifyLevel,
    imageUrl,
    isStudent: row.isStudent,
    sourceCount: row.sourceCount,
    firstSeenAt: row.firstSeenAt.toISOString(),
    lastSeenAt: row.lastSeenAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

// ---- 等级与核实（规则透明，页内有说明）----
// S=免费/近免费+官方核实+简单易领；A=大额优惠或官方核实但有条件；B=社区线索/条件复杂/价值一般。未核实最高 B。
const HARD_CONDITION = /绑卡|自动续费|信用卡|邀请好友|先付费|充值|开通.*会员|办卡|贷款|外币卡|visa|万事达|满\d|满额/i;

function computeGrade(args: {
  verifyLevel: VerifyLevel;
  condition: string;
  valueLabel: string;
  title: string;
  detail: string;
  isHot: boolean;
  isPermanent: boolean;
}): Grade {
  const freeish =
    /免费|0元|¥0|限免|白嫖/.test(`${args.valueLabel} ${args.title} ${args.detail}`) ||
    args.isPermanent;
  const easy = !args.condition.trim() || !HARD_CONDITION.test(args.condition);
  if (args.verifyLevel === "official") {
    return freeish && easy ? "S" : "A";
  }
  if (args.verifyLevel === "multi" && easy && (freeish || args.isHot)) return "A";
  return "B";
}

const REGION_KEYWORDS: [string, string][] = [
  ["广东", "广东"], ["广州", "广东"], ["深圳", "广东"], ["佛山", "广东"], ["东莞", "广东"],
  ["全国", "全国"],
  ["甘肃", "甘肃"], ["兰州", "甘肃"], ["黑龙江", "黑龙江"], ["哈尔滨", "黑龙江"],
  ["北京", "北京"], ["上海", "上海"], ["浙江", "浙江"], ["杭州", "浙江"],
  ["江苏", "江苏"], ["南京", "江苏"], ["四川", "四川"], ["成都", "四川"],
  ["湖北", "湖北"], ["武汉", "湖北"], ["湖南", "湖南"], ["长沙", "湖南"],
  ["山东", "山东"], ["河南", "河南"], ["河北", "河北"], ["陕西", "陕西"], ["西安", "陕西"],
  ["重庆", "重庆"], ["天津", "天津"], ["福建", "福建"], ["安徽", "安徽"], ["江西", "江西"],
  ["辽宁", "辽宁"], ["吉林", "吉林"], ["云南", "云南"], ["贵州", "贵州"], ["广西", "广西"],
  ["海南", "海南"], ["山西", "山西"], ["内蒙古", "内蒙古"], ["新疆", "新疆"],
  ["西藏", "西藏"], ["青海", "青海"], ["宁夏", "宁夏"],
];

function detectRegion(text: string, modelRegion: string): string {
  const r = modelRegion.trim();
  if (r) {
    for (const [kw, label] of REGION_KEYWORDS) if (r.includes(kw)) return label;
    if (r.length <= 8 && !/未知|未注明|不限/.test(r)) return r;
  }
  for (const [kw, label] of REGION_KEYWORDS) if (text.includes(kw)) return label;
  return "";
}

function detectStudent(text: string): boolean {
  return /学生|高校|在读|学籍|校园/.test(text);
}

function scopeOf(category: Category): Scope {
  return category === "ai" || category === "game" || category === "travel" ? "intl" : "life";
}

// ---- 抓取条目的内部形状（搜索提取与官方 API 统一成这个）----
type RawItem = {
  category: Category;
  platform: string;
  title: string;
  detail: string;
  valueLabel: string;
  claimMethod: string;
  code: string | null;
  condition: string;
  sourceUrl: string;
  sourceName: string;
  isHot: boolean;
  isPermanent: boolean;
  expiresOn: string | null;
  expiresAtMs: number | null;
  region: string;
  imageUrl: string;
  official: boolean;
};

const extractedItem = z.object({
  platform: z.string().describe("平台或品牌名，如 京东、腾讯视频、云闪付、Epic"),
  title: z.string().describe("福利内容一句话，如 超级会员25个月低价、搜口令领大额优惠券"),
  detail: z.string().describe("补充说明：适用范围、门槛细节等，只写来源明确提到的，没有就空字符串"),
  valueLabel: z.string().describe("价值/价格，如 免费领取、约25-30元、实付160元；来源没写金额就空字符串，禁止估算编造"),
  claimMethod: z.string().describe("领取方式，如 打开APP活动页领取；来源没写就空字符串"),
  code: z.string().nullable().describe("口令/淘口令/兑换码原文，来源明确给出才填，否则 null，禁止编造"),
  condition: z.string().describe("领取条件，如 需绑卡自动续费、需邀请好友、新人专享、满30可用、学生专享；无条件或来源未提就空字符串"),
  sourceUrl: z.string().describe("该条福利的来源链接，必须原样复制输入中某条结果的 URL"),
  isHot: z.boolean().describe("是否重磅：价值高、无门槛或限时稀缺才为 true"),
  isPermanent: z.boolean().describe("来源明确说长期有效/永久免费才为 true"),
  expiresOn: z.string().nullable().describe("截止日期 YYYY-MM-DD，来源明确给出完整日期才填，否则 null，禁止推测"),
  expiresTime: z.string().nullable().describe("截止时刻 HH:MM（24小时制），来源明确给出才填，否则 null"),
  region: z.string().describe("适用地区：全国/广东/其他省份名；来源未提地区就空字符串，不要猜"),
});

const extractionSchema = z.object({ items: z.array(extractedItem).max(8) });

const OFFICIAL_SUFFIXES = [
  "gov.cn", "meituan.com", "dianping.com", "jd.com", "taobao.com", "tmall.com",
  "alipay.com", "unionpay.com", "95516.com", "epicgames.com", "steampowered.com",
  "trip.com", "ctrip.com", "fliggy.com", "pinduoduo.com", "ele.me", "microsoft.com",
  "google.com", "github.com", "apple.com", "bilibili.com", "qq.com", "iqiyi.com",
  "youku.com", "music.163.com", "wps.cn", "baidu.com", "aliyun.com", "tencent.com",
  "douyin.com", "xiaohongshu.com", "12306.cn", "csair.com", "ceair.com", "gog.com",
  "openai.com", "anthropic.com", "cursor.com", "notion.so", "figma.com", "canva.com",
  "adobe.com", "jetbrains.com", "cloudflare.com", "vercel.com", "netlify.com",
  "supabase.com", "huggingface.co", "nvidia.com", "xueqiu.com",
];

function isOfficialSource(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return OFFICIAL_SUFFIXES.some((s) => host === s || host.endsWith(`.${s}`));
  } catch {
    return false;
  }
}

// ---- 去重：同一福利每次搜索的标题说法都会变，不能只靠平台+标题原文判重 ----
// 稳定判重信号（任一命中即同一福利）：平台相近 + 口令相同 / 《产品名》相同 /
// 标题高度相似（bigram Dice、包含、长公共子串）/ 标题较相似且价值与截止日期都相同。
// 两个口令都存在且不同、或《产品名》都存在且不重叠时，明确判为不同福利（如美团不同口令、Steam 不同游戏）。

type DealIdentity = {
  platform: string;
  title: string;
  code: string | null;
  valueLabel: string;
  expiresOn: string | null;
  sourceUrl: string;
  category?: string;
  official?: boolean;
  verifyLevel?: string;
};

function normText(s: string): string {
  return s
    .toLowerCase()
    .replace(/(\d+(?:\.\d+)?)\s*美元/g, "$$$1")
    .replace(/[^\p{L}\p{N}$%]+/gu, "");
}

function platformCore(platform: string): string {
  const p = platform.trim().toLowerCase();
  const cjk = p.match(/^[\u4e00-\u9fff]+/);
  if (cjk) return cjk[0];
  const latin = p.match(/^[a-z0-9]+/);
  return latin ? latin[0] : normText(p);
}

function platformSimilar(a: string, b: string): boolean {
  const na = normText(a);
  const nb = normText(b);
  if (na === nb) return true;
  if (platformCore(a) === platformCore(b)) return true;
  const [short, long] = na.length <= nb.length ? [na, nb] : [nb, na];
  return short.length >= 2 && long.includes(short);
}

function quotedNames(title: string): string[] {
  return [...title.matchAll(/《([^》]+)》/g)].map((m) => normText(m[1] ?? "")).filter(Boolean);
}

function bigramDice(a: string, b: string): number {
  if (!a || !b) return 0;
  const grams = (s: string) => new Set([...s].slice(0, -1).map((_, i) => s.slice(i, i + 2)));
  const ga = grams(a);
  const gb = grams(b);
  if (ga.size === 0 || gb.size === 0) return a === b ? 1 : 0;
  let hit = 0;
  for (const g of ga) if (gb.has(g)) hit += 1;
  return (2 * hit) / (ga.size + gb.size);
}

function longestCommonSubstring(a: string, b: string): number {
  let best = 0;
  let prev = new Array<number>(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    const cur = new Array<number>(b.length + 1).fill(0);
    for (let j = 1; j <= b.length; j++) {
      if (a[i - 1] === b[j - 1]) {
        cur[j] = (prev[j - 1] ?? 0) + 1;
        if ((cur[j] ?? 0) > best) best = cur[j] ?? 0;
      }
    }
    prev = cur;
  }
  return best;
}

function sameDeal(a: DealIdentity, b: DealIdentity): boolean {
  const codeA = a.code ? normText(a.code) : "";
  const codeB = b.code ? normText(b.code) : "";
  if (codeA && codeB && codeA !== codeB) return false;
  const quotedA = quotedNames(a.title);
  const quotedB = quotedNames(b.title);
  // 官方接口条目是canonical集合：同平台同分类同截止日的免费活动，搜索抓到的中英文别名版并入官方条目
  const aOff = a.official === true || a.verifyLevel === "official";
  const bOff = b.official === true || b.verifyLevel === "official";
  if (
    aOff !== bOff &&
    platformSimilar(a.platform, b.platform) &&
    a.category &&
    a.category === b.category &&
    a.expiresOn &&
    a.expiresOn === b.expiresOn &&
    /免费/.test(a.title) &&
    /免费/.test(b.title)
  ) {
    return true;
  }
  if (quotedA.length && quotedB.length && !quotedA.some((q) => quotedB.includes(q))) return false;
  if (!platformSimilar(a.platform, b.platform)) {
    // 同一来源页 + 标题相近 = 同一活动（不同平台名/分类抓到的同一活动，如广东文旅券）
    if (a.sourceUrl && a.sourceUrl === b.sourceUrl) {
      const dice0 = bigramDice(normText(a.title), normText(b.title));
      if (dice0 >= 0.32) return true;
    }
    return false;
  }
  if (codeA && codeA === codeB) return true;
  if (quotedA.some((q) => quotedB.includes(q))) return true;
  const ta = normText(a.title);
  const tb = normText(b.title);
  if (ta === tb) return true;
  const dice = bigramDice(ta, tb);
  if (dice >= 0.62) return true;
  const minLen = Math.min(ta.length, tb.length);
  if (minLen >= 6 && (ta.includes(tb) || tb.includes(ta))) return true;
  if (dice >= 0.45 && minLen > 0 && longestCommonSubstring(ta, tb) / minLen >= 0.7) return true;
  if (
    dice >= 0.5 &&
    a.valueLabel.trim() &&
    normText(a.valueLabel) === normText(b.valueLabel) &&
    a.expiresOn === b.expiresOn
  ) {
    return true;
  }
  const numbers = (s: string) => new Set(s.match(/\d+(?:\.\d+)?/g) ?? []);
  const sharedNumbers = [...numbers(a.title)].filter((n) => numbers(b.title).has(n)).length;
  if (
    dice >= 0.35 &&
    sharedNumbers >= 2 &&
    ((a.sourceUrl && a.sourceUrl === b.sourceUrl) ||
      (a.expiresOn !== null && a.expiresOn === b.expiresOn))
  ) {
    return true;
  }
  return false;
}

function stableKey(item: DealIdentity): string {
  const core = platformCore(item.platform);
  if (item.code?.trim()) return `${core}|code:${normText(item.code)}`;
  const quoted = quotedNames(item.title)[0];
  if (quoted) return `${core}|《${quoted}》`;
  return `${core}|${normText(item.title)}`;
}

// ---- 数据源 1：全网搜索 + 结构化提取（七类都走，游戏类另有官方 API 补充）----
const QUERIES: Record<Category, (date: string) => string[]> = {
  shopping: (d) => [
    `${d} 京东 淘宝天猫 拼多多 优惠券 红包 好价 免费领取 大促活动`,
    `${d} 淘宝百亿补贴 京东秒杀 拼多多百亿补贴 今日好价 大额券`,
  ],
  ai: (d) => [`${d} AI工具 免费额度 学生免费 平台赠送会员 API免费试用`],
  vip: (d) => [
    `${d} 腾讯视频 爱奇艺 优酷 芒果TV 会员免费领 活动优惠`,
    `${d} B站大会员 网易云音乐 QQ音乐 WPS超级会员 百度网盘 会员活动 低价`,
  ],
  life: (d) => [`${d} 美团外卖 淘宝闪购 京东外卖 红包 神券 咖啡奶茶买一送一 电影票 免费领取`],
  bank: (d) => [`${d} 云闪付 银联 广东 银行支付 立减金 消费券 免费领取`],
  game: (d) => [`${d} Epic Steam GOG 免费游戏 免费领取 游戏福利`],
  travel: (d) => [`${d} 飞猪 携程 广东文旅消费券 Trip.com 机票 酒店 优惠券 免费领取`],
};

const CATEGORY_BOUNDARY: Record<Category, string> = {
  shopping: "购物只收电商平台优惠券/红包/精选好价，不收外卖红包；好价必须写明价格与原价依据，禁止编造淘口令和价格。",
  ai: "AI 只收 AI 工具免费额度、平台赠送会员、学生计划、云服务抵扣金与软件限免，不收影音会员。",
  vip: "VIP 只收影音/音乐/办公等会员活动（腾讯视频、爱奇艺、B站、网易云、QQ音乐、WPS、百度网盘等），不收 AI 模型额度。",
  life: "生活只收外卖红包、咖啡奶茶、电影票、本地生活券，不收电商大促和银行立减。",
  bank: "银行只收云闪付/银联/银行支付立减金与消费券；优先全国和广东能用的，其他地区必须在 region 写明省份。",
  game: "游戏只收免费领取的游戏与大额折扣，不收游戏内充值返利。",
  travel: "出行只收机票/酒店/文旅消费券与境外出行优惠；优先全国和广东能用的，其他地区必须在 region 写明省份。",
};

async function fetchCategory(ctx: Ctx, category: Category, today: string): Promise<RawItem[]> {
  type SearchResult = { title: string; url: string | null; source?: string | null; snippet?: string | null };
  const searches = await Promise.all(
    QUERIES[category](cnDate(today)).map((q) => ctx.tool.web_search(q, { language_code: "zh" })),
  );
  const seenUrls = new Set<string>();
  const results: (SearchResult & { url: string })[] = [];
  for (const res of searches) {
    const content = res.content as { results?: SearchResult[] } | null;
    for (const r of content?.results ?? []) {
      if (!r.url || seenUrls.has(r.url)) continue;
      seenUrls.add(r.url);
      results.push(r as SearchResult & { url: string });
    }
  }
  results.splice(8);
  if (results.length === 0) return [];
  const urlSet = new Set(results.map((r) => r.url as string));
  const corpus = results
    .map((r, i) => `【结果${i + 1}】标题：${r.title}\nURL：${r.url}\n来源：${r.source ?? ""}\n内容：${(r.snippet ?? "").slice(0, 2000)}`)
    .join("\n\n");
  const prompt = [
    `今天是${cnDate(today)}。下面是关于「${CATEGORY_LABELS[category]}」类免费/优惠福利的搜索结果，请从中提取真实、当前仍可领取的条目，最多6条。`,
    `硬性规则：`,
    `1. 只提取内容中明确写到的福利；金额、截止日期、口令/兑换码没有明确写到的字段一律留空或 null，绝不推测编造。`,
    `2. 已明确过期（截止日期早于今天）的不要；同一福利只保留一条。`,
    `3. 排除：办信用卡、贷款、理财开户、充值返现类；需要先付费、绑卡自动续费、邀请好友才能领的，要么不收录，要么在 condition 里明确写出该条件。`,
    `4. 用户是在读本科生、人在广东、只有银联卡：优先真正免费、无门槛、学生可领、全国或广东能用的福利；需要 Visa/万事达等外币卡的在 condition 里标明；其他省份专属的要在 region 写明省份。`,
    `5. sourceUrl 必须原样复制对应结果的 URL，不要改写。`,
    `6. 如果结果里没有合格的福利，返回空数组，不要凑数。`,
    `7. ${CATEGORY_BOUNDARY[category]}`,
    ``,
    corpus,
  ].join("\n");
  const extracted = await ctx.inference.complete(prompt, { schema: extractionSchema, timeout_secs: 120 });
  const out: RawItem[] = [];
  for (const item of extracted.items.slice(0, 6)) {
    if (!urlSet.has(item.sourceUrl)) continue;
    if (!item.platform.trim() || !item.title.trim()) continue;
    let expiresOn = item.expiresOn;
    if (expiresOn && !/^\d{4}-\d{2}-\d{2}$/.test(expiresOn)) expiresOn = null;
    if (expiresOn && expiresOn < today) continue;
    let expiresAtMs: number | null = null;
    if (expiresOn) {
      const time = item.expiresTime && /^\d{2}:\d{2}$/.test(item.expiresTime) ? item.expiresTime : "23:59";
      const ms = Date.parse(`${expiresOn}T${time}:59+08:00`);
      expiresAtMs = Number.isNaN(ms) ? null : ms;
      if (expiresAtMs !== null && expiresAtMs < Date.now() - 3600_000) continue;
    }
    const src = results.find((r) => r.url === item.sourceUrl);
    out.push({
      category,
      platform: item.platform.trim(),
      title: item.title.trim(),
      detail: item.detail.trim(),
      valueLabel: item.valueLabel.trim(),
      claimMethod: item.claimMethod.trim(),
      code: item.code?.trim() ? item.code.trim() : null,
      condition: item.condition.trim(),
      sourceUrl: item.sourceUrl,
      sourceName: src?.source ?? "",
      isHot: item.isHot,
      isPermanent: item.isPermanent && !expiresOn,
      expiresOn,
      expiresAtMs,
      region: detectRegion(`${item.platform} ${item.title} ${item.detail} ${item.condition}`, item.region),
      imageUrl: "",
      official: !item.code && isOfficialSource(item.sourceUrl),
    });
  }
  return out;
}

// ---- 数据源 2：Epic 免费游戏官方 API（2026-12-29 实测 200）----
const EPIC_API =
  "https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=zh-CN&country=CN&allowCountries=CN";

type EpicElement = {
  title?: string;
  productSlug?: string;
  keyImages?: { type?: string; url?: string }[];
  price?: { totalPrice?: { originalPrice?: number; discountPrice?: number } };
  promotions?: {
    promotionalOffers?: { promotionalOffers?: { startDate?: string; endDate?: string; discountSetting?: { discountPercentage?: number } }[] }[];
    upcomingPromotionalOffers?: { promotionalOffers?: { startDate?: string; endDate?: string; discountSetting?: { discountPercentage?: number } }[] }[];
  } | null;
};

async function fetchEpic(): Promise<RawItem[]> {
  const res = await fetch(EPIC_API, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`Epic API 返回 ${res.status}`);
  const json = (await res.json()) as {
    data?: { Catalog?: { searchStore?: { elements?: EpicElement[] } } };
  };
  const elements = json.data?.Catalog?.searchStore?.elements ?? [];
  const now = Date.now();
  const out: RawItem[] = [];
  for (const el of elements) {
    const promos = [
      ...(el.promotions?.promotionalOffers ?? []).flatMap((g) => g.promotionalOffers ?? []),
      ...(el.promotions?.upcomingPromotionalOffers ?? []).flatMap((g) => g.promotionalOffers ?? []),
    ].filter((p) => (p.discountSetting?.discountPercentage ?? 100) === 0 && p.endDate);
    const promo = promos.find((p) => Date.parse(p.endDate ?? "") > now);
    if (!promo?.endDate || !el.title) continue;
    const startMs = promo.startDate ? Date.parse(promo.startDate) : 0;
    const endMs = Date.parse(promo.endDate);
    const upcoming = startMs > now;
    const mystery = /^mystery/i.test(el.title) || !el.productSlug || el.productSlug === "[]";
    const original = el.price?.totalPrice?.originalPrice ?? 0;
    const image =
      el.keyImages?.find((i) => i.type === "OfferImageWide")?.url ??
      el.keyImages?.find((i) => i.type === "DieselStoreFrontWide")?.url ??
      el.keyImages?.find((i) => i.type === "OfferImageTall")?.url ??
      "";
    out.push({
      category: "game",
      platform: "Epic",
      title: mystery ? "《神秘游戏》即将免费揭晓" : `《${el.title}》免费领取`,
      detail: upcoming
        ? `将于 ${shanghaiDateOf(startMs)} 开始免费领取，领取后永久保留在游戏库。`
        : "限时免费，领取后永久保留在游戏库。",
      valueLabel: upcoming
        ? "即将免费（尚未开始）"
        : original > 0
          ? `免费领取（原价¥${(original / 100).toFixed(0)}）`
          : "免费领取",
      claimMethod: upcoming
        ? "开始后打开 Epic 商店免费游戏页，登录后点「获取」入库"
        : "打开 Epic 商店免费游戏页，登录后点「获取」入库",
      code: null,
      condition: upcoming ? "尚未开始，开始后需注册 Epic 账号领取" : "需注册 Epic 账号",
      sourceUrl:
        !mystery && el.productSlug
          ? `https://store.epicgames.com/zh-CN/p/${el.productSlug}`
          : "https://store.epicgames.com/zh-CN/free-games",
      sourceName: "Epic 官方商店",
      isHot: !mystery,
      isPermanent: false,
      expiresOn: shanghaiDateOf(endMs),
      expiresAtMs: endMs,
      region: "全国",
      imageUrl: image,
      official: true,
    });
  }
  return out;
}

// ---- 数据源 3：Steam 特惠官方 API（2026-12-29 实测 200，CNY 价格）----
const STEAM_API = "https://store.steampowered.com/api/featuredcategories?cc=CN&l=schinese";

type SteamItem = {
  id?: number;
  name?: string;
  discount_percent?: number;
  original_price?: number;
  final_price?: number;
  header_image?: string;
  discount_expiration?: number;
};

async function fetchSteam(): Promise<RawItem[]> {
  const res = await fetch(STEAM_API, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`Steam API 返回 ${res.status}`);
  const json = (await res.json()) as { specials?: { items?: SteamItem[] } };
  const seen = new Set<number>();
  const items = (json.specials?.items ?? [])
    .filter((i) => {
      if (!i.id || !i.name || seen.has(i.id)) return false;
      seen.add(i.id);
      return (i.discount_percent ?? 0) >= 40 && (i.final_price ?? 0) > 0;
    })
    .sort((a, b) => (b.discount_percent ?? 0) - (a.discount_percent ?? 0))
    .slice(0, 8);
  return items.map((i) => {
    const endMs = i.discount_expiration ? i.discount_expiration * 1000 : null;
    const finalYuan = ((i.final_price ?? 0) / 100).toFixed(1).replace(/\.0$/, "");
    const origYuan = ((i.original_price ?? 0) / 100).toFixed(0);
    return {
      category: "game" as Category,
      platform: "Steam",
      title: `《${i.name}》限时特惠`,
      detail: `Steam 国区特惠，折扣 ${i.discount_percent}% 。`,
      valueLabel: `¥${finalYuan}（-${i.discount_percent}%，原价¥${origYuan}）`,
      claimMethod: "打开 Steam 商店页购买入库",
      code: null,
      condition: "付费购买，非免费领取",
      sourceUrl: `https://store.steampowered.com/app/${i.id}`,
      sourceName: "Steam 官方商店",
      isHot: (i.discount_percent ?? 0) >= 75,
      isPermanent: false,
      expiresOn: endMs ? shanghaiDateOf(endMs) : null,
      expiresAtMs: endMs,
      region: "全国",
      imageUrl: i.header_image ?? "",
      official: true,
    };
  });
}

// ---- 数据源 4：反斗限免 RSS（软件限免，2026-12-29 实测 200）----
function decodeXml(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchApprcn(): Promise<RawItem[]> {
  const res = await fetch("https://free.apprcn.com/feed", {
    headers: { accept: "application/rss+xml, text/xml" },
  });
  if (!res.ok) throw new Error(`反斗限免 RSS 返回 ${res.status}`);
  const xml = await res.text();
  const out: RawItem[] = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    if (out.length >= 6) break;
    const block = m[1] ?? "";
    const title = decodeXml(block.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? "");
    const link = decodeXml(block.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? "");
    const desc = decodeXml(block.match(/<description>([\s\S]*?)<\/description>/)?.[1] ?? "");
    if (!title || !/^https?:\/\//.test(link)) continue;
    out.push({
      category: "ai",
      platform: "App限免",
      title,
      detail: desc.slice(0, 160),
      valueLabel: "限时免费",
      claimMethod: "打开来源页查看领取方式",
      code: null,
      condition: "",
      sourceUrl: link,
      sourceName: "反斗限免",
      isHot: false,
      isPermanent: false,
      expiresOn: null,
      expiresAtMs: null,
      region: "",
      imageUrl: "",
      official: false,
    });
  }
  return out;
}

type SourceReport = { name: string; ok: boolean; detail: string };

async function fetchAllDeals(ctx: Ctx): Promise<{ items: RawItem[]; sources: SourceReport[] }> {
  const today = shanghaiToday();
  const tasks: { name: string; run: () => Promise<RawItem[]> }[] = [
    ...schema.CATEGORIES.map((c) => ({
      name: `全网搜索·${CATEGORY_LABELS[c]}`,
      run: () => fetchCategory(ctx, c, today),
    })),
    { name: "Epic 官方 API", run: fetchEpic },
    { name: "Steam 官方 API", run: fetchSteam },
    { name: "反斗限免 RSS", run: fetchApprcn },
  ];
  const settled = await Promise.allSettled(tasks.map((t) => t.run()));
  const items: RawItem[] = [];
  const sources: SourceReport[] = [];
  settled.forEach((s, i) => {
    const name = tasks[i]?.name ?? `来源${i + 1}`;
    if (s.status === "fulfilled") {
      items.push(...s.value);
      sources.push({ name, ok: true, detail: `抓到 ${s.value.length} 条` });
    } else {
      sources.push({
        name,
        ok: false,
        detail: s.reason instanceof Error ? s.reason.message.slice(0, 120) : "抓取失败",
      });
    }
  });
  if (items.length === 0) {
    throw new Error("全部数据源都没有返回可用福利");
  }
  // 官方来源优先保留，再按稳定信号去重（同一活动只留一条）
  const sorted = [...items].sort((a, b) => Number(b.official) - Number(a.official));
  const kept: RawItem[] = [];
  for (const item of sorted) {
    if (!kept.some((k) => sameDeal(k, item))) kept.push(item);
  }
  return { items: kept, sources };
}

// 合并库里已有的重复条目（只动搜索入库的，手动记的不碰）：
// 每组重复保留信息更新的一条（lastSeenAt 最新），收藏/已领取取并集，firstSeenAt 取最早。
async function sweepDuplicates(ctx: Ctx): Promise<number> {
  const db = ctx.db<typeof schema>();
  const rows = (await db.select().from(schema.deals)).filter((r) => r.origin === "search");
  const parent = rows.map((_, i) => i);
  const find = (i: number): number => {
    let root = i;
    while (parent[root] !== root) root = parent[root] ?? root;
    return root;
  };
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i];
      const b = rows[j];
      if (a && b && sameDeal(a, b)) parent[find(j)] = find(i);
    }
  }
  const groups = new Map<number, DealRow[]>();
  rows.forEach((row, i) => {
    const root = find(i);
    groups.set(root, [...(groups.get(root) ?? []), row]);
  });
  let removed = 0;
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const sorted = [...group].sort(
      (a, b) =>
        Number(b.verifyLevel === "official") - Number(a.verifyLevel === "official") ||
        b.lastSeenAt.getTime() - a.lastSeenAt.getTime() ||
        b.id - a.id,
    );
    const keeper = sorted[0];
    if (!keeper) continue;
    await db
      .update(schema.deals)
      .set({
        isFavorite: group.some((r) => r.isFavorite),
        isClaimed: group.some((r) => r.isClaimed),
        sourceCount: Math.max(...group.map((r) => r.sourceCount), new Set(group.map((r) => r.sourceUrl).filter(Boolean)).size),
        firstSeenAt: new Date(Math.min(...group.map((r) => r.firstSeenAt.getTime()))),
        updatedAt: new Date(),
      })
      .where(eq(schema.deals.id, keeper.id));
    for (const loser of sorted.slice(1)) {
      await db.delete(schema.deals).where(eq(schema.deals.id, loser.id));
      removed += 1;
    }
  }
  return removed;
}

type SaveSummary = { added: number; updated: number; expired: number; merged: number };

// 把来源图片字节存进自己的 blob 存储，页面只渲染自有副本；失败就留空占位，不造假图。
async function storeImage(ctx: Ctx, dealId: number, imageUrl: string): Promise<string | null> {
  try {
    const res = await fetch(imageUrl);
    if (!res.ok) return null;
    const contentType = res.headers.get("content-type") ?? "";
    if (!/^image\/(png|jpeg|gif|webp)/.test(contentType)) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length === 0 || bytes.length > 3_000_000) return null;
    const key = `deal-img-${dealId}`;
    await ctx.blobs.put(key, bytes, { contentType: contentType.split(";")[0] ?? "image/jpeg" });
    return key;
  } catch {
    return null;
  }
}

async function saveDeals(
  ctx: Ctx,
  items: RawItem[],
  sources: SourceReport[],
): Promise<SaveSummary> {
  const db = ctx.db<typeof schema>();
  const today = shanghaiToday();
  const now = new Date();
  const summary: SaveSummary = { added: 0, updated: 0, expired: 0, merged: 0 };

  // 先合并历史重复，再逐条匹配更新，避免标题说法变化时新增重复卡。
  summary.merged = await sweepDuplicates(ctx);
  const existing = await db.select().from(schema.deals);

  for (const item of items) {
    const prev = existing.find((r) => r.origin === "search" && sameDeal(r, item));
    const prevImageUrl = prev?.imageUrl ?? "";
    const sourceCount = prev
      ? prev.sourceUrl !== item.sourceUrl
        ? Math.min(prev.sourceCount + 1, 9)
        : prev.sourceCount
      : 1;
    const verifyLevel: VerifyLevel = item.official
      ? "official"
      : sourceCount >= 2
        ? "multi"
        : "community";
    const fields = {
      category: item.category,
      scope: scopeOf(item.category),
      platform: item.platform,
      title: item.title,
      detail: item.detail,
      valueLabel: item.valueLabel,
      claimMethod: item.claimMethod,
      code: item.code,
      condition: item.condition,
      sourceUrl: item.sourceUrl,
      sourceName: item.sourceName,
      verified: verifyLevel === "official",
      isHot: item.isHot,
      isPermanent: item.isPermanent,
      expiresOn: item.expiresOn,
      expiresAt: item.expiresAtMs ? new Date(item.expiresAtMs) : null,
      expired: false,
      grade: computeGrade({ verifyLevel, ...item }),
      region: item.region,
      verifyLevel,
      imageUrl: item.imageUrl || prev?.imageUrl || "",
      isStudent: detectStudent(`${item.title} ${item.detail} ${item.condition}`),
      sourceCount,
      lastSeenAt: now,
      updatedAt: now,
    };
    let dealId: number;
    if (prev) {
      dealId = prev.id;
      const key = stableKey(fields);
      const keyTaken = existing.some((r) => r.id !== prev.id && r.dedupeKey === key);
      await db
        .update(schema.deals)
        .set(keyTaken ? fields : { ...fields, dedupeKey: key })
        .where(eq(schema.deals.id, prev.id));
      Object.assign(prev, fields, keyTaken ? {} : { dedupeKey: key });
      summary.updated += 1;
    } else {
      const [inserted] = await db
        .insert(schema.deals)
        .values({
          ...fields,
          dedupeKey: stableKey(fields),
          origin: "search",
          firstSeenAt: now,
          createdAt: now,
        })
        .returning();
      if (!inserted) continue;
      dealId = inserted.id;
      existing.push(inserted);
      summary.added += 1;
    }
    // 图片：新图或还没存过字节才抓，存自有 blob
    const row = existing.find((r) => r.id === dealId);
    if (item.imageUrl && row && (prevImageUrl !== item.imageUrl || !row.imageBlobKey)) {
      const blobKey = await storeImage(ctx, dealId, item.imageUrl);
      if (blobKey) {
        await db
          .update(schema.deals)
          .set({ imageBlobKey: blobKey })
          .where(eq(schema.deals.id, dealId));
        row.imageBlobKey = blobKey;
      }
    }
  }

  // 过期标记与清理：截止已过的标 expired（收藏保留并标失效）；过期超过7天且未收藏未领取的搜索条目移除。
  const cutoff = now.getTime() - 7 * 86400_000;
  for (const row of existing) {
    const endMs = row.expiresAt
      ? row.expiresAt.getTime()
      : row.expiresOn
        ? Date.parse(`${row.expiresOn}T23:59:59+08:00`)
        : null;
    if (endMs === null) continue;
    if (endMs < now.getTime() && !row.expired) {
      await db.update(schema.deals).set({ expired: true, updatedAt: now }).where(eq(schema.deals.id, row.id));
      row.expired = true;
      summary.expired += 1;
    }
    if (endMs < cutoff && row.origin === "search" && !row.isFavorite && !row.isClaimed) {
      await db.delete(schema.deals).where(eq(schema.deals.id, row.id));
    }
  }
  void today;

  // 来源状态如实入库（成功/失败+原因+时间），主页展开区展示
  for (const s of sources) {
    await db
      .insert(schema.sourceStatus)
      .values({ name: s.name, ok: s.ok, detail: s.detail, checkedAt: now })
      .onConflictDoUpdate({
        target: schema.sourceStatus.name,
        set: { ok: s.ok, detail: s.detail, checkedAt: now },
      });
  }
  return summary;
}

const sourceStatusSchema = z.object({
  name: z.string(),
  ok: z.boolean(),
  detail: z.string(),
  checkedAt: z.string(),
});

export const Actions = {
  listDeals: defineAction({
    description: "列出全部福利（购物/AI/VIP/生活/银行/游戏/出行七类，含等级与核实状态）、各数据源状态与上次抓取时间。",
    request: z.object({}),
    response: z.object({
      deals: z.array(dealSchema),
      status: refreshStatusSchema,
      sources: z.array(sourceStatusSchema),
      today: z.string(),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.deals).orderBy(desc(schema.deals.lastSeenAt)).limit(600);
      const sources = await db.select().from(schema.sourceStatus);
      return {
        deals: await Promise.all(rows.map((r) => toDeal(ctx, r))),
        status: await refreshStatus(ctx, REFRESH_KEY),
        sources: sources.map((s) => ({
          name: s.name,
          ok: s.ok,
          detail: s.detail,
          checkedAt: s.checkedAt.toISOString(),
        })),
        today: shanghaiToday(),
      };
    },
  }),

  refreshDeals: defineAction({
    description: "一键抓取全部七类福利：全网搜索核实 + Epic/Steam 官方 API + 反斗限免，去重、更新等级与核实状态、标记过期。手动按钮与每天 8/12/20 定时都调用它。",
    request: z.object({}),
    response: z.object({
      status: refreshStatusSchema,
      count: z.number(),
      summary: z.object({
        added: z.number(),
        updated: z.number(),
        expired: z.number(),
        merged: z.number(),
        failedSources: z.array(z.string()),
      }),
    }),
    async handler(ctx) {
      let count = 0;
      let summary: SaveSummary = { added: 0, updated: 0, expired: 0, merged: 0 };
      let failedSources: string[] = [];
      const status = await refreshData(ctx, REFRESH_KEY, {
        label: "今日情报",
        timeoutMs: 300_000,
        fetch: async () => {
          const data = await fetchAllDeals(ctx);
          count = data.items.length;
          failedSources = data.sources.filter((s) => !s.ok).map((s) => s.name);
          return data;
        },
        save: async (data) => {
          summary = await saveDeals(ctx, data.items, data.sources);
        },
      });
      ctx.invalidateQueries();
      return { status, count, summary: { ...summary, failedSources } };
    },
  }),

  addDeal: defineAction({
    description: "手动记一条福利（category 为 shopping/ai/vip/life/bank/game/travel 七类之一）。",
    request: z.object({
      category: z.enum(schema.CATEGORIES),
      platform: z.string().trim().min(1, "平台不能为空").max(40),
      title: z.string().trim().min(1, "福利内容不能为空").max(120),
      detail: z.string().trim().max(500).default(""),
      valueLabel: z.string().trim().max(60).default(""),
      claimMethod: z.string().trim().max(200).default(""),
      code: z.string().trim().max(60).default(""),
      condition: z.string().trim().max(120).default(""),
      region: z.string().trim().max(20).default(""),
      sourceUrl: z.string().trim().max(500).default(""),
      expiresOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
      isPermanent: z.boolean().default(false),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const now = new Date();
      const expiresAt = args.expiresOn
        ? new Date(Date.parse(`${args.expiresOn}T23:59:59+08:00`))
        : null;
      const [inserted] = await db
        .insert(schema.deals)
        .values({
          dedupeKey: `manual-${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`,
          category: args.category,
          scope: scopeOf(args.category),
          platform: args.platform,
          title: args.title,
          detail: args.detail,
          valueLabel: args.valueLabel,
          claimMethod: args.claimMethod,
          code: args.code ? args.code : null,
          condition: args.condition,
          sourceUrl: args.sourceUrl,
          sourceName: "手动添加",
          verified: false,
          isHot: false,
          isPermanent: args.isPermanent && !args.expiresOn,
          expiresOn: args.expiresOn,
          expiresAt,
          expired: expiresAt ? expiresAt.getTime() < now.getTime() : false,
          origin: "manual",
          grade: "B",
          region: detectRegion(`${args.title} ${args.detail} ${args.condition}`, args.region),
          verifyLevel: "community",
          isStudent: detectStudent(`${args.title} ${args.detail} ${args.condition}`),
          firstSeenAt: now,
          lastSeenAt: now,
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: schema.deals.id });
      if (!inserted) throw new Error("保存失败，请重试");
      ctx.invalidateQueries();
      return { id: inserted.id };
    },
  }),

  toggleFavorite: defineAction({
    description: "收藏或取消收藏一条福利。",
    request: z.object({ id: z.number().int(), favorite: z.boolean() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.update(schema.deals).set({ isFavorite: args.favorite, updatedAt: new Date() }).where(eq(schema.deals.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  toggleClaimed: defineAction({
    description: "标记或取消标记一条福利为已领取。",
    request: z.object({ id: z.number().int(), claimed: z.boolean() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.update(schema.deals).set({ isClaimed: args.claimed, updatedAt: new Date() }).where(eq(schema.deals.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteDeal: defineAction({
    description: "删除一条福利情报。",
    request: z.object({ id: z.number().int() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.deals).where(eq(schema.deals.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  dedupeDeals: defineAction({
    description: "合并重复福利条目（保留信息更新的一条，收藏/已领取不丢失），返回清理条数与七类剩余条数。",
    request: z.object({}),
    response: z.object({
      removed: z.number(),
      total: z.number(),
      byCategory: z.record(z.string(), z.number()),
    }),
    async handler(ctx) {
      const removed = await sweepDuplicates(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.deals);
      const byCategory: Record<string, number> = {};
      for (const c of schema.CATEGORIES) byCategory[c] = rows.filter((r) => r.category === c).length;
      ctx.invalidateQueries();
      return { removed, total: rows.length, byCategory };
    },
  }),

  clearExpired: defineAction({
    description: "清理全部已过期且未收藏的福利。",
    request: z.object({}),
    response: z.object({ removed: z.number() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.deals);
      const now = Date.now();
      let removed = 0;
      for (const row of rows) {
        const endMs = row.expiresAt
          ? row.expiresAt.getTime()
          : row.expiresOn
            ? Date.parse(`${row.expiresOn}T23:59:59+08:00`)
            : null;
        const isExp = row.expired || (endMs !== null && endMs < now);
        if (isExp && !row.isFavorite) {
          await db.delete(schema.deals).where(eq(schema.deals.id, row.id));
          removed += 1;
        }
      }
      ctx.invalidateQueries();
      return { removed };
    },
  }),
} satisfies ActionsModule;
