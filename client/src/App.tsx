import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import {
  BadgeCheck,
  CalendarClock,
  Check,
  ChevronDown,
  Copy,
  Crown,
  ExternalLink,
  Flame,
  Gamepad2,
  GraduationCap,
  Home,
  Landmark,
  MapPin,
  Plane,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  Sparkles,
  Star,
  Trash2,
  TriangleAlert,
  UtensilsCrossed,
  X,
} from "lucide-react";
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";

const FIELDS = actionFields<typeof Actions>();

type Deal = ApiResponse<typeof api, "listDeals">["deals"][number];
type Category = Deal["category"];
type Tab = "home" | Category;

const CATEGORIES: { key: Category; label: string; subtitle: string; icon: ReactNode; color: string }[] = [
  { key: "shopping", label: "购物", subtitle: "京东·淘宝天猫·拼多多·精选好价", icon: <ShoppingBag size={20} />, color: "#e02b20" },
  { key: "ai", label: "AI", subtitle: "平台赠送·免费会员·算力额度·学生计划", icon: <Sparkles size={20} />, color: "#7c3aed" },
  { key: "vip", label: "VIP", subtitle: "腾讯视频·爱奇艺·B站·网易云等会员", icon: <Crown size={20} />, color: "#b97e04" },
  { key: "life", label: "生活", subtitle: "外卖红包·咖啡奶茶·电影票", icon: <UtensilsCrossed size={20} />, color: "#12805c" },
  { key: "bank", label: "银行", subtitle: "云闪付·银联·银行立减金消费券", icon: <Landmark size={20} />, color: "#2563eb" },
  { key: "game", label: "游戏", subtitle: "Epic·Steam·GOG 免费领取与特惠", icon: <Gamepad2 size={20} />, color: "#0e7490" },
  { key: "travel", label: "出行", subtitle: "机票·酒店·文旅消费券·境外优惠", icon: <Plane size={20} />, color: "#c026d3" },
];
const CAT_LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.key, c.label])) as Record<string, string>;
const CAT_COLOR = Object.fromEntries(CATEGORIES.map((c) => [c.key, c.color])) as Record<string, string>;

const VERIFY_LABEL: Record<Deal["verifyLevel"], string> = {
  official: "官方核实",
  multi: "多源一致",
  community: "社区线索·未核实",
};

function shanghaiDateOf(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

function fmtBeijing(iso: string): string {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

function fmtTime(iso: string): string {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

function endMs(d: Deal): number | null {
  if (d.expiresAt) return new Date(d.expiresAt).getTime();
  if (d.expiresOn) return Date.parse(`${d.expiresOn}T23:59:59+08:00`);
  return null;
}

function isExpired(d: Deal, now: number): boolean {
  const end = endMs(d);
  return d.expired || (end !== null && end < now);
}

function expiryText(d: Deal, now: number): string {
  const end = endMs(d);
  if (isExpired(d, now)) return "已失效";
  if (d.isPermanent) return "长期有效";
  if (end === null) return "截止未注明";
  const diff = end - now;
  const dateStr = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(end));
  if (diff < 3600_000) return `截止 ${dateStr}，剩 ${Math.max(1, Math.round(diff / 60_000))} 分钟`;
  if (diff < 86400_000) {
    const h = Math.floor(diff / 3600_000);
    const m = Math.round((diff % 3600_000) / 60_000);
    return `截止 ${dateStr}，剩 ${h} 小时${m ? ` ${m} 分` : ""}`;
  }
  return `截止 ${dateStr}，剩 ${Math.ceil(diff / 86400_000)} 天`;
}

function gradeRank(g: Deal["grade"]): number {
  return g === "S" ? 0 : g === "A" ? 1 : 2;
}

function regionRank(d: Deal): number {
  if (!d.region || d.region === "全国" || d.region === "广东") return 0;
  return 1;
}

function usableByMe(d: Deal): boolean {
  if (regionRank(d) > 0) return false;
  return !/绑卡|自动续费|信用卡|visa|万事达|外币卡/i.test(d.condition);
}

function valueNumber(d: Deal): number {
  const nums = (d.valueLabel.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
  return nums.length ? Math.max(...nums) : 0;
}

type SortKey = "recommend" | "newest" | "expiring" | "value";
type StatFilter = "all" | "expiring" | "claimed" | "favorite" | "new" | "hot" | "permanent";

export function App() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["deals"], queryFn: () => api.listDeals({}) });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["deals"] });

  const [tab, setTab] = useState<Tab>("home");
  const [search, setSearch] = useState("");
  const [platform, setPlatform] = useState("all");
  const [grade, setGrade] = useState<"all" | Deal["grade"]>("all");
  const [sort, setSort] = useState<SortKey>("recommend");
  const [stat, setStat] = useState<StatFilter>("all");
  const [onlyMine, setOnlyMine] = useState(false);
  const [onlyStudent, setOnlyStudent] = useState(false);
  const [showExpired, setShowExpired] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [showSources, setShowSources] = useState(false);
  const [showGradeHelp, setShowGradeHelp] = useState(false);
  const [notice, setNotice] = useState("");
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const refresh = useMutation({
    mutationFn: () => api.refreshDeals({}),
    onSuccess: (r) => {
      const s = r.summary;
      setNotice(
        `抓取完成：新增 ${s.added} 条，更新 ${s.updated} 条${s.expired ? `，${s.expired} 条已失效` : ""}${s.merged ? `，合并重复 ${s.merged} 条` : ""}${s.failedSources.length ? `；失败来源：${s.failedSources.join("、")}` : ""}。`,
      );
    },
    onError: () => setNotice("抓取失败，已保留之前的情报，稍后再试。"),
    onSettled: invalidate,
  });

  // 打开时数据超过 6 小时自动后台抓取一次
  const autoRefreshed = useRef(false);
  const asOf = query.data?.status.asOf ?? null;
  useEffect(() => {
    if (autoRefreshed.current || !query.data) return;
    const stale = !asOf || Date.now() - new Date(asOf).getTime() > 6 * 3600_000;
    if (stale) {
      autoRefreshed.current = true;
      setNotice("情报超过 6 小时没更新，正在自动抓取最新福利…");
      refresh.mutate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query.data, asOf]);

  const toggleFav = useMutation({
    mutationFn: (d: Deal) => api.toggleFavorite({ id: d.id, favorite: !d.isFavorite }),
    onError: () => setNotice("收藏保存失败，请重试。"),
    onSettled: invalidate,
  });
  const toggleClaimed = useMutation({
    mutationFn: (d: Deal) => api.toggleClaimed({ id: d.id, claimed: !d.isClaimed }),
    onError: () => setNotice("标记保存失败，请重试。"),
    onSettled: invalidate,
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.deleteDeal({ id }),
    onSuccess: () => setNotice("已删除这条情报。"),
    onError: () => setNotice("删除失败，请重试。"),
    onSettled: invalidate,
  });
  const clearExpired = useMutation({
    mutationFn: () => api.clearExpired({}),
    onSuccess: (r) => setNotice(r.removed ? `已清理 ${r.removed} 条失效福利。` : "没有可清理的失效福利。"),
    onError: () => setNotice("清理失败，请重试。"),
    onSettled: invalidate,
  });

  const data = query.data;
  const today = data?.today ?? "";
  const deals = useMemo(() => data?.deals ?? [], [data]);

  const catStats = useMemo(() => {
    const map = new Map<Category, { valid: number; s: number; expiring: number; expired: number; todayNew: number }>();
    for (const c of CATEGORIES) map.set(c.key, { valid: 0, s: 0, expiring: 0, expired: 0, todayNew: 0 });
    for (const d of deals) {
      const st = map.get(d.category);
      if (!st) continue;
      if (shanghaiDateOf(d.firstSeenAt) === today && !isExpired(d, now)) st.todayNew += 1;
      if (isExpired(d, now)) {
        st.expired += 1;
        continue;
      }
      st.valid += 1;
      if (d.grade === "S") st.s += 1;
      const end = endMs(d);
      if (end !== null && end - now < 86400_000) st.expiring += 1;
    }
    return map;
  }, [deals, today, now]);

  const top5 = useMemo(() => {
    return deals
      .filter((d) => !isExpired(d, now) && !d.isClaimed && !/将于.*开始|尚未开始/.test(`${d.detail} ${d.condition}`))
      .sort((a, b) => {
        const ea = endMs(a);
        const eb = endMs(b);
        const urgentA = ea !== null && ea - now < 86400_000 ? 0 : 1;
        const urgentB = eb !== null && eb - now < 86400_000 ? 0 : 1;
        return (
          gradeRank(a.grade) - gradeRank(b.grade) ||
          urgentA - urgentB ||
          regionRank(a) - regionRank(b) ||
          Number(b.isStudent) - Number(a.isStudent) ||
          (ea ?? Infinity) - (eb ?? Infinity) ||
          valueNumber(b) - valueNumber(a)
        );
      })
      .slice(0, 5);
  }, [deals, now]);

  const switchTab = (next: Tab) => {
    setTab(next);
    setPlatform("all");
    setStat("all");
    setSearch("");
  };

  const catDeals = useMemo(
    () => (tab === "home" ? [] : deals.filter((d) => d.category === tab)),
    [deals, tab],
  );
  const platforms = useMemo(() => [...new Set(catDeals.map((d) => d.platform))].sort(), [catDeals]);
  const catStatCounts = useMemo(
    () => ({
      expiring: catDeals.filter((d) => {
        const end = endMs(d);
        return !isExpired(d, now) && end !== null && end - now < 86400_000;
      }).length,
      claimed: catDeals.filter((d) => d.isClaimed).length,
      favorite: catDeals.filter((d) => d.isFavorite).length,
      todayNew: catDeals.filter((d) => shanghaiDateOf(d.firstSeenAt) === today && !isExpired(d, now)).length,
      hot: catDeals.filter((d) => d.isHot && !isExpired(d, now)).length,
      permanent: catDeals.filter((d) => d.isPermanent && !isExpired(d, now)).length,
    }),
    [catDeals, now, today],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = catDeals.filter((d) => {
      if (platform !== "all" && d.platform !== platform) return false;
      if (grade !== "all" && d.grade !== grade) return false;
      if (onlyMine && !usableByMe(d)) return false;
      if (onlyStudent && !d.isStudent) return false;
      if (stat === "expiring") {
        const end = endMs(d);
        if (isExpired(d, now) || end === null || end - now >= 86400_000) return false;
      }
      if (stat === "claimed" && !d.isClaimed) return false;
      if (stat === "favorite" && !d.isFavorite) return false;
      if (stat === "new" && shanghaiDateOf(d.firstSeenAt) !== today) return false;
      if (stat === "hot" && !d.isHot) return false;
      if (stat === "permanent" && !d.isPermanent) return false;
      if (
        q &&
        ![d.platform, d.title, d.detail, d.claimMethod, d.code ?? "", d.region, CAT_LABEL[d.category] ?? ""]
          .join(" ")
          .toLowerCase()
          .includes(q)
      )
        return false;
      return true;
    });
    const byRecommend = (a: Deal, b: Deal) =>
      Number(isExpired(a, now)) - Number(isExpired(b, now)) ||
      Number(a.isClaimed) - Number(b.isClaimed) ||
      gradeRank(a.grade) - gradeRank(b.grade) ||
      regionRank(a) - regionRank(b) ||
      Number(b.isStudent) - Number(a.isStudent) ||
      (endMs(a) ?? Infinity) - (endMs(b) ?? Infinity) ||
      new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime();
    switch (sort) {
      case "newest":
        return [...list].sort(
          (a, b) =>
            Number(isExpired(a, now)) - Number(isExpired(b, now)) ||
            new Date(b.firstSeenAt).getTime() - new Date(a.firstSeenAt).getTime(),
        );
      case "expiring":
        return [...list].sort(
          (a, b) =>
            Number(isExpired(a, now)) - Number(isExpired(b, now)) ||
            (endMs(a) ?? Infinity) - (endMs(b) ?? Infinity),
        );
      case "value":
        return [...list].sort(
          (a, b) =>
            Number(isExpired(a, now)) - Number(isExpired(b, now)) ||
            valueNumber(b) - valueNumber(a) ||
            gradeRank(a.grade) - gradeRank(b.grade),
        );
      default:
        return [...list].sort(byRecommend);
    }
  }, [catDeals, search, platform, grade, onlyMine, onlyStudent, stat, sort, now, today]);

  const liveList = filtered.filter((d) => !isExpired(d, now));
  const expiredList = filtered.filter((d) => isExpired(d, now));
  const showExpiredSection = stat === "claimed" || stat === "favorite" || showExpired;
  const totalValid = CATEGORIES.reduce((sum, c) => sum + (catStats.get(c.key)?.valid ?? 0), 0);
  const totalTodayNew = CATEGORIES.reduce((sum, c) => sum + (catStats.get(c.key)?.todayNew ?? 0), 0);

  const cardProps = (d: Deal) => ({
    deal: d,
    now,
    today,
    onFav: () => toggleFav.mutate(d),
    onClaimed: () => toggleClaimed.mutate(d),
    onDelete: () => remove.mutate(d.id),
    onNotice: setNotice,
  });

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />

      {/* 顶部页签：主页 / 购物 / AI / VIP / 生活 / 银行 / 游戏 / 出行，角标=今日新增 */}
      <nav
        aria-label="福利分类"
        className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--surface)]/95 pt-safe backdrop-blur"
      >
        <div className="mx-auto flex w-full max-w-3xl gap-1 overflow-x-auto px-3 py-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <TabButton active={tab === "home"} label="主页" icon={<Home size={16} />} badge={totalTodayNew} onClick={() => switchTab("home")} />
          {CATEGORIES.map((c) => (
            <TabButton
              key={c.key}
              active={tab === c.key}
              label={c.label}
              icon={c.icon}
              badge={catStats.get(c.key)?.todayNew ?? 0}
              onClick={() => switchTab(c.key)}
            />
          ))}
        </div>
      </nav>

      <main className="mx-auto w-full max-w-3xl px-4 pb-10">
        {notice && (
          <p role="status" className="mt-3 rounded-xl bg-[var(--green-bg)] px-3 py-2 text-sm">
            {notice}
          </p>
        )}

        {query.isPending ? (
          <p className="py-16 text-center text-[var(--dim)]">正在打开羊毛情报站…</p>
        ) : query.isError ? (
          <div className="py-16 text-center">
            <p className="text-[var(--dim)]">情报加载失败。</p>
            <button type="button" onClick={() => query.refetch()} className="mt-3 rounded-xl bg-[var(--accent)] px-5 py-2 font-bold text-white">
              重新加载
            </button>
          </div>
        ) : tab === "home" ? (
          <>
            <section aria-label="一键抓取" className="mt-4">
              <button
                type="button"
                onClick={() => refresh.mutate()}
                disabled={refresh.isPending}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] px-3 py-4 text-base font-bold text-white shadow-sm disabled:opacity-60 sm:text-lg"
              >
                <RefreshCw size={20} className={refresh.isPending ? "animate-spin" : ""} />
                {refresh.isPending ? "正在抓取七类福利…" : "一键抓取（购物 + AI + VIP + 生活 + 银行 + 游戏 + 出行）"}
              </button>
              <p className="mt-2 text-center text-xs leading-relaxed text-[var(--dim)]" role="status">
                {refresh.isPending
                  ? "全网搜索核实中，游戏类直连 Epic / Steam 官方接口…"
                  : data?.status.error
                    ? `上次抓取失败，显示的是之前的情报${data.status.asOf ? `（更新于 ${fmtBeijing(data.status.asOf)}）` : ""}`
                    : data?.status.asOf
                      ? `共 ${totalValid} 条有效福利 · 今日新增 ${totalTodayNew} 条 · 上次抓取 ${fmtBeijing(data.status.asOf)}（北京时间）· 每天 8:00 / 12:00 / 20:00 自动抓取`
                      : "尚未抓取过，点上方按钮抓第一批福利"}
              </p>
            </section>

            {top5.length > 0 && (
              <section aria-label="今日最值得领" className="mt-5">
                <h2 className="flex items-center gap-1.5 text-lg font-bold">
                  <Flame size={18} className="text-[var(--red)]" />
                  今日最值得领
                </h2>
                <ul className="mt-2 grid gap-3">
                  {top5.map((d) => (
                    <DealCard key={d.id} {...cardProps(d)} showCategory />
                  ))}
                </ul>
              </section>
            )}

            <section aria-label="分类总览" className="mt-6">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold">七类福利</h2>
                <button
                  type="button"
                  onClick={() => setShowAdd(true)}
                  className="flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm font-semibold"
                >
                  <Plus size={15} /> 记一条
                </button>
              </div>
              <ul className="mt-2 grid gap-3 sm:grid-cols-2">
                {CATEGORIES.map((c) => {
                  const st = catStats.get(c.key) ?? { valid: 0, s: 0, expiring: 0, expired: 0, todayNew: 0 };
                  return (
                    <li key={c.key}>
                      <button
                        type="button"
                        onClick={() => switchTab(c.key)}
                        aria-label={`打开${c.label}，${st.valid} 条有效福利`}
                        className="w-full rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 text-left shadow-sm"
                      >
                        <span className="flex items-center gap-2.5">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-white" style={{ backgroundColor: c.color }}>
                            {c.icon}
                          </span>
                          <span className="min-w-0">
                            <span className="flex items-center gap-1.5 text-base font-bold">
                              {c.label}
                              {st.todayNew > 0 && (
                                <span className="rounded-full bg-[var(--accent)] px-1.5 py-0.5 text-[11px] font-bold text-white">今日+{st.todayNew}</span>
                              )}
                            </span>
                            <span className="block truncate text-xs text-[var(--dim)]">{c.subtitle}</span>
                          </span>
                          <span className="ml-auto shrink-0 text-right">
                            <span className="block text-2xl font-bold leading-none tabular-nums">{st.valid}</span>
                            <span className="text-[11px] text-[var(--dim)]">条有效福利</span>
                          </span>
                        </span>
                        <span className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--dim)]">
                          <span>S级 <b className="text-[var(--red)]">{st.s}</b> 条</span>
                          <span>24小时内截止 <b className="text-[var(--red)]">{st.expiring}</b> 条</span>
                          <span>失效提醒 {st.expired} 条</span>
                        </span>
                        <span className="mt-1 block text-xs text-[var(--dim)]">
                          每天 8:00 / 12:00 / 20:00 抓取{data?.status.asOf ? ` · 上次 ${fmtTime(data.status.asOf)}` : ""}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>

            <section className="mt-6 rounded-3xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
              <button
                type="button"
                aria-expanded={showGradeHelp}
                onClick={() => setShowGradeHelp(!showGradeHelp)}
                className="flex w-full items-center justify-between px-4 py-3.5 font-bold"
              >
                等级怎么定的？
                <ChevronDown size={18} className={showGradeHelp ? "rotate-180 transition-transform" : "transition-transform"} />
              </button>
              {showGradeHelp && (
                <div className="space-y-1.5 px-4 pb-4 text-sm leading-relaxed text-[var(--dim)]">
                  <p><GradeBadge grade="S" /> 免费或近免费 + 官方核实 + 简单易领，先领这些。</p>
                  <p><GradeBadge grade="A" /> 大额优惠，或官方核实但有条件（如付费特惠、需开通服务）。</p>
                  <p><GradeBadge grade="B" /> 社区线索未核实、条件复杂或价值一般，领取前以官方页面为准。未核实的最高只给 B 级。</p>
                  <p>核实状态分三档：官方核实（来源是官方/政府站点或官方接口）、多源一致（多个来源都报了同一活动）、社区线索·未核实（口令/兑换码类一律未核实）。</p>
                </div>
              )}
              <div className="border-t border-[var(--border)]">
                <button
                  type="button"
                  aria-expanded={showSources}
                  onClick={() => setShowSources(!showSources)}
                  className="flex w-full items-center justify-between px-4 py-3.5 font-bold"
                >
                  来源状态
                  <ChevronDown size={18} className={showSources ? "rotate-180 transition-transform" : "transition-transform"} />
                </button>
                {showSources && (
                  <div className="px-4 pb-4">
                    {(data?.sources.length ?? 0) === 0 ? (
                      <p className="text-sm text-[var(--dim)]">还没抓取过，抓一次后这里会显示每个来源的成功/失败情况。</p>
                    ) : (
                      <ul className="space-y-1.5 text-sm">
                        {data?.sources.map((s) => (
                          <li key={s.name} className="flex flex-wrap items-baseline gap-x-2">
                            <span className={s.ok ? "text-[var(--green)]" : "text-[var(--red)]"}>●</span>
                            <span className="font-semibold">{s.name}</span>
                            <span className="text-[var(--dim)]">
                              {s.ok ? s.detail : `失败：${s.detail}`} · {fmtBeijing(s.checkedAt)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
                      购物好价没有公开接口（什么值得买等站有反爬），走全网搜索核实官方/平台活动页，只收精选好价与大额券，不灌线报数量；价格与口令只写来源原文，结算以平台为准。
                    </p>
                  </div>
                )}
              </div>
            </section>
          </>
        ) : (
          <>
            <div className="mt-4 grid grid-cols-3 gap-2" role="group" aria-label="按状态筛选">
              {(
                [
                  { key: "new", label: "今日新增", value: catStatCounts.todayNew },
                  { key: "hot", label: "重磅福利", value: catStatCounts.hot },
                  { key: "expiring", label: "24h内截止", value: catStatCounts.expiring },
                  { key: "permanent", label: "永久免费", value: catStatCounts.permanent },
                  { key: "claimed", label: "已领取", value: catStatCounts.claimed },
                  { key: "favorite", label: "我的收藏", value: catStatCounts.favorite },
                ] as { key: StatFilter; label: string; value: number }[]
              ).map((t) => (
                <button
                  key={t.key}
                  type="button"
                  aria-pressed={stat === t.key}
                  onClick={() => setStat(stat === t.key ? "all" : t.key)}
                  className={`rounded-2xl border px-2 py-3 text-left ${
                    stat === t.key ? "border-[var(--accent)] bg-[var(--accent)] text-white" : "border-[var(--border)] bg-[var(--surface)]"
                  }`}
                >
                  <span className="block text-xs opacity-80">{t.label}</span>
                  <span className="block text-xl font-bold tabular-nums">{t.value}</span>
                </button>
              ))}
            </div>

            <div className="mt-3 flex gap-2">
              <label className="relative flex-1">
                <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
                <input
                  aria-label={`搜${CAT_LABEL[tab]}平台、活动`}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={`搜${CAT_LABEL[tab]}平台、活动…`}
                  className="w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] py-3 pl-10 pr-3 text-base outline-none focus:border-[var(--accent)]"
                />
              </label>
              <button
                type="button"
                onClick={() => refresh.mutate()}
                disabled={refresh.isPending}
                aria-label="一键抓取全部七类"
                className="flex shrink-0 items-center gap-1 rounded-2xl bg-[var(--accent)] px-3.5 font-bold text-white disabled:opacity-60"
              >
                <RefreshCw size={17} className={refresh.isPending ? "animate-spin" : ""} />
                抓取
              </button>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2">
              <select aria-label="全部平台" value={platform} onChange={(e) => setPlatform(e.target.value)} className="min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2 py-2.5 text-sm">
                <option value="all">全部平台</option>
                {platforms.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
              <select aria-label="全部等级" value={grade} onChange={(e) => setGrade(e.target.value as "all" | Deal["grade"])} className="min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2 py-2.5 text-sm">
                <option value="all">全部等级</option>
                <option value="S">S级</option>
                <option value="A">A级</option>
                <option value="B">B级</option>
              </select>
              <select aria-label="排序方式" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2 py-2.5 text-sm">
                <option value="recommend">推荐排序</option>
                <option value="newest">最新</option>
                <option value="expiring">即将截止</option>
                <option value="value">价值优先</option>
              </select>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2" role="group" aria-label="快捷过滤">
              <ToggleChip active={onlyMine} onClick={() => setOnlyMine(!onlyMine)} label="只看我能用的" />
              <ToggleChip active={onlyStudent} onClick={() => setOnlyStudent(!onlyStudent)} label="只看学生福利" />
              <span className="ml-auto text-xs text-[var(--dim)]">
                {CAT_LABEL[tab]}共 {catStats.get(tab)?.valid ?? 0} 条有效 · 每天 8/12/20 抓取
                {data?.status.asOf ? ` · 上次 ${fmtTime(data.status.asOf)}` : ""}
              </span>
            </div>

            <section aria-label={`${CAT_LABEL[tab]}福利列表`} className="mt-3">
              {catDeals.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-5 py-10 text-center">
                  <p className="text-lg font-bold">{CAT_LABEL[tab]}类暂时没有福利</p>
                  <p className="mt-1 text-sm text-[var(--dim)]">
                    {data?.status.asOf
                      ? `上次抓取 ${fmtBeijing(data.status.asOf)}，这一类没抓到合格的条目，不放假条目凑数。点「抓取」再试一次。`
                      : "还没抓取过，点上方「抓取」搜第一批。"}
                  </p>
                </div>
              ) : liveList.length === 0 && expiredList.length === 0 ? (
                <p className="py-10 text-center text-[var(--dim)]">这个筛选下暂时没有福利，换个平台/等级或清空搜索试试。</p>
              ) : (
                <ul className="grid gap-3">
                  {liveList.map((d) => (
                    <DealCard key={d.id} {...cardProps(d)} />
                  ))}
                </ul>
              )}

              {expiredList.length > 0 && (
                <div className="mt-6">
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      aria-expanded={showExpiredSection}
                      onClick={() => setShowExpired(!showExpired)}
                      className="py-2 font-bold text-[var(--dim)]"
                    >
                      已失效（{expiredList.length}）{showExpiredSection ? " ▾" : " ▸"}
                    </button>
                    <button
                      type="button"
                      onClick={() => clearExpired.mutate()}
                      disabled={clearExpired.isPending}
                      className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--dim)] disabled:opacity-60"
                    >
                      清理失效
                    </button>
                  </div>
                  {showExpiredSection && (
                    <ul className="grid gap-3 opacity-70">
                      {expiredList.map((d) => (
                        <DealCard key={d.id} {...cardProps(d)} />
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </section>
          </>
        )}

        <p className="mt-8 text-center text-xs leading-relaxed text-[var(--dim)]">
          按钮只跳转来源页（官方核实的直达官方活动页），登录与领取由你本人完成，不自动登录、不自动填码。
          <br />
          社区线索·未核实的条目领取前请以官方页面为准。
        </p>
      </main>

      {showAdd && (
        <AddDealSheet
          initialCategory={tab === "home" ? "shopping" : tab}
          onClose={() => setShowAdd(false)}
          onSaved={() => {
            setShowAdd(false);
            setNotice("已记下这条福利。");
            invalidate();
          }}
        />
      )}
    </div>
  );
}

function TabButton({
  active,
  label,
  icon,
  badge,
  onClick,
}: {
  active: boolean;
  label: string;
  icon: ReactNode;
  badge: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={badge > 0 ? `${label}，今日新增 ${badge} 条` : label}
      onClick={onClick}
      className={`relative flex shrink-0 items-center gap-1 rounded-full px-3.5 py-2 text-[15px] font-bold ${
        active ? "bg-[var(--accent)] text-white" : "text-[var(--dim)]"
      }`}
    >
      <span className="[&_svg]:h-4 [&_svg]:w-4">{icon}</span>
      {label}
      {badge > 0 && (
        <span
          className={`absolute -right-0.5 -top-1 min-w-4 rounded-full px-1 text-center text-[10px] font-bold leading-4 ${
            active ? "bg-white text-[var(--accent)]" : "bg-[var(--accent)] text-white"
          }`}
        >
          {badge}
        </span>
      )}
    </button>
  );
}

function ToggleChip({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`rounded-full px-3.5 py-2 text-sm font-semibold ${
        active ? "bg-[var(--text)] text-[var(--bg)]" : "border border-[var(--border)] bg-[var(--surface)] text-[var(--dim)]"
      }`}
    >
      {label}
    </button>
  );
}

function GradeBadge({ grade }: { grade: Deal["grade"] }) {
  const cls =
    grade === "S"
      ? "bg-[var(--accent)] text-white"
      : grade === "A"
        ? "bg-[var(--green-bg)] text-[var(--green)]"
        : "bg-[var(--bg)] text-[var(--dim)]";
  return <span className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-xs font-bold ${cls}`}>{grade}级</span>;
}

function DealCard({
  deal: d,
  now,
  today,
  showCategory,
  onFav,
  onClaimed,
  onDelete,
  onNotice,
}: {
  deal: Deal;
  now: number;
  today: string;
  showCategory?: boolean;
  onFav: () => void;
  onClaimed: () => void;
  onDelete: () => void;
  onNotice: (s: string) => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const expired = isExpired(d, now);
  const end = endMs(d);
  const urgent = !expired && end !== null && end - now < 86400_000;
  const updatedToday =
    shanghaiDateOf(d.lastSeenAt) === today && shanghaiDateOf(d.firstSeenAt) !== today;

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotice(`${label}已复制：${text.length > 40 ? `${text.slice(0, 40)}…` : text}`);
    } catch {
      onNotice(`${label}是「${text}」，长按复制。`);
    }
  };

  const verifyCls =
    d.verifyLevel === "official"
      ? "bg-[var(--green-bg)] text-[var(--green)]"
      : d.verifyLevel === "multi"
        ? "bg-[var(--blue-bg)] text-[var(--blue)]"
        : "bg-[var(--gold-bg)] text-[var(--gold)]";

  return (
    <li className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
      <div className="flex gap-3">
        {d.imageUrl ? (
          <img
            src={d.imageUrl}
            alt={`${d.platform} ${d.title}`}
            className="h-20 w-28 shrink-0 rounded-2xl object-cover"
            loading="lazy"
          />
        ) : (
          <span
            aria-hidden
            className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl text-2xl font-bold text-white"
            style={{ backgroundColor: CAT_COLOR[d.category] ?? "#888" }}
          >
            {d.platform.slice(0, 1)}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <GradeBadge grade={d.grade} />
            <span className={`flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-semibold ${verifyCls}`}>
              <BadgeCheck size={12} />
              {VERIFY_LABEL[d.verifyLevel]}
              {d.sourceCount > 1 ? ` · ${d.sourceCount}个来源` : ""}
            </span>
            {showCategory && (
              <span className="rounded-full bg-[var(--bg)] px-2 py-0.5 text-xs font-semibold text-[var(--dim)]">
                {CAT_LABEL[d.category]}
              </span>
            )}
            {d.isHot && !expired && (
              <span className="flex items-center gap-0.5 rounded-full bg-[var(--red-bg)] px-2 py-0.5 text-xs font-bold text-[var(--red)]">
                <Flame size={12} /> 重磅
              </span>
            )}
            {/将于.*开始|尚未开始/.test(`${d.detail} ${d.condition}`) && !expired && (
              <span className="rounded-full bg-[var(--gold-bg)] px-2 py-0.5 text-xs font-bold text-[var(--gold)]">即将开始</span>
            )}
            {updatedToday && !expired && (
              <span className="rounded-full bg-[var(--blue-bg)] px-2 py-0.5 text-xs font-semibold text-[var(--blue)]">今日更新</span>
            )}
            <button
              type="button"
              onClick={onFav}
              aria-label={d.isFavorite ? `取消收藏 ${d.title}` : `收藏 ${d.title}`}
              aria-pressed={d.isFavorite}
              className="ml-auto rounded-full p-1.5"
            >
              <Star size={20} className={d.isFavorite ? "fill-[#f2b705] text-[#f2b705]" : "text-[var(--dim)]"} />
            </button>
          </div>
          <h3 className="mt-1.5 text-base font-bold leading-snug">
            <span className="text-[var(--dim)]">{d.platform} · </span>
            {d.title}
          </h3>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            {d.valueLabel && <span className="text-lg font-bold leading-none text-[var(--red)]">{d.valueLabel}</span>}
            {d.region && (
              <span
                className={`flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-semibold ${
                  regionRank(d) === 0 ? "bg-[var(--green-bg)] text-[var(--green)]" : "bg-[var(--gold-bg)] text-[var(--gold)]"
                }`}
              >
                <MapPin size={11} />
                {d.region}
                {regionRank(d) > 0 ? "专属" : ""}
              </span>
            )}
            {d.isStudent && (
              <span className="flex items-center gap-0.5 rounded-full bg-[var(--blue-bg)] px-2 py-0.5 text-xs font-semibold text-[var(--blue)]">
                <GraduationCap size={12} /> 学生
              </span>
            )}
          </div>
        </div>
      </div>

      {d.detail && <p className="mt-2.5 text-sm leading-relaxed text-[var(--dim)]">{d.detail}</p>}

      <p className={`mt-2 flex items-center gap-1 text-sm font-semibold ${urgent || expired ? "text-[var(--red)]" : "text-[var(--dim)]"}`}>
        <CalendarClock size={15} />
        {expiryText(d, now)}
        {urgent && <span className="rounded-full bg-[var(--red-bg)] px-2 py-0.5 text-xs font-bold">限量先到先得，抓紧</span>}
      </p>

      {d.condition && (
        <p className="mt-2 flex items-start gap-1.5 rounded-xl bg-[var(--gold-bg)] px-2.5 py-2 text-sm font-medium text-[var(--gold)]">
          <TriangleAlert size={15} className="mt-0.5 shrink-0" />
          条件：{d.condition}
        </p>
      )}
      {d.claimMethod && <p className="mt-2 text-sm leading-relaxed">领取：{d.claimMethod}</p>}
      {d.code && (
        <button
          type="button"
          onClick={() => copyText(d.code ?? "", "口令")}
          aria-label={`复制口令 ${d.code}`}
          className="mt-2 flex w-full items-center justify-between rounded-xl border border-dashed border-[var(--gold)] bg-[var(--gold-bg)] px-3 py-2 text-left"
        >
          <span className="min-w-0 truncate text-sm">
            口令 <span className="font-mono text-base font-bold tracking-wide">{d.code}</span>
          </span>
          <Copy size={15} className="shrink-0 text-[var(--gold)]" />
        </button>
      )}

      <p className="mt-2 text-xs text-[var(--dim)]">
        来源：{d.sourceName || "全网搜索"} · 抓取于 {fmtBeijing(d.lastSeenAt)}
        {d.verifyLevel === "community" ? " · 未核实，以官方页面为准" : ""}
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-dashed border-[var(--border)] pt-3">
        {d.sourceUrl ? (
          <a
            href={d.sourceUrl}
            target="_blank"
            rel="noreferrer"
            aria-label={`${d.verifyLevel === "official" ? "去官方活动" : "查看来源"}：${d.platform} ${d.title}`}
            className={`flex items-center gap-1 rounded-xl px-4 py-2.5 font-bold text-white ${expired ? "bg-[var(--dim)]" : "bg-[var(--accent)]"}`}
          >
            {d.verifyLevel === "official" ? "去官方活动" : "查看来源"} <ExternalLink size={15} />
          </a>
        ) : (
          <span className="rounded-xl bg-[var(--bg)] px-3 py-2.5 text-sm text-[var(--dim)]">无来源链接</span>
        )}
        {d.sourceUrl && (
          <button
            type="button"
            onClick={() => copyText(d.sourceUrl, "链接")}
            aria-label={`复制链接：${d.title}`}
            className="flex items-center gap-1 rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm font-semibold"
          >
            <Copy size={14} /> 复制链接
          </button>
        )}
        <span className="flex-1" />
        <button
          type="button"
          onClick={onClaimed}
          aria-label={d.isClaimed ? `取消已领取 ${d.title}` : `标记已领取 ${d.title}`}
          aria-pressed={d.isClaimed}
          className={`flex items-center gap-1 rounded-full px-3 py-2 text-sm font-semibold ${
            d.isClaimed ? "bg-[var(--green-bg)] text-[var(--green)]" : "border border-[var(--border)] text-[var(--dim)]"
          }`}
        >
          <Check size={15} />
          {d.isClaimed ? "已领取" : "标记已领取"}
        </button>
        {confirmDelete ? (
          <button type="button" onClick={onDelete} aria-label={`确认删除 ${d.title}`} className="rounded-full bg-[var(--red-bg)] px-3 py-2 text-sm font-bold text-[var(--red)]">
            确认删
          </button>
        ) : (
          <button type="button" onClick={() => setConfirmDelete(true)} aria-label={`删除 ${d.title}`} className="rounded-full p-2 text-[var(--dim)]">
            <Trash2 size={17} />
          </button>
        )}
      </div>
    </li>
  );
}

function AddDealSheet({
  initialCategory,
  onClose,
  onSaved,
}: {
  initialCategory: Category;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [category, setCategory] = useState<Category>(initialCategory);
  const [platform, setPlatform] = useState("");
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [valueLabel, setValueLabel] = useState("");
  const [claimMethod, setClaimMethod] = useState("");
  const [code, setCode] = useState("");
  const [condition, setCondition] = useState("");
  const [region, setRegion] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [expiresOn, setExpiresOn] = useState("");
  const [isPermanent, setIsPermanent] = useState(false);
  const [error, setError] = useState("");

  const add = useMutation({
    mutationFn: () =>
      api.addDeal({
        category,
        platform: platform.trim(),
        title: title.trim(),
        detail: detail.trim(),
        valueLabel: valueLabel.trim(),
        claimMethod: claimMethod.trim(),
        code: code.trim(),
        condition: condition.trim(),
        region: region.trim(),
        sourceUrl: sourceUrl.trim(),
        expiresOn: expiresOn || null,
        isPermanent,
      }),
    onSuccess: onSaved,
    onError: () => setError("保存失败，检查一下填写内容再试。"),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!platform.trim()) return setError("平台不能为空，比如「京东」。");
    if (!title.trim()) return setError("福利内容不能为空。");
    if (sourceUrl.trim() && !/^https?:\/\//.test(sourceUrl.trim()))
      return setError("来源链接要以 http:// 或 https:// 开头。");
    setError("");
    add.mutate();
  };

  const inputCls =
    "w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-base outline-none focus:border-[var(--accent)]";
  const labelCls = "mb-1 block text-sm font-semibold";

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/50 sm:items-center sm:justify-center" role="dialog" aria-modal="true" aria-label="记一条福利">
      <form onSubmit={submit} className="max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl bg-[var(--surface)] p-5 pb-safe sm:max-w-lg sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">记一条福利</h2>
          <button type="button" onClick={onClose} aria-label="关闭" className="rounded-full p-2 text-[var(--dim)]">
            <X size={20} />
          </button>
        </div>

        <label className={labelCls} htmlFor="add-category">分类</label>
        <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="福利分类">
          {CATEGORIES.map((c) => (
            <button
              key={c.key}
              type="button"
              aria-pressed={category === c.key}
              onClick={() => setCategory(c.key)}
              className={`rounded-full px-3.5 py-2 text-sm font-bold ${
                category === c.key ? "bg-[var(--accent)] text-white" : "border border-[var(--border)] text-[var(--dim)]"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls} htmlFor="add-platform">平台 *</label>
            <input {...FIELDS.addDeal.platform} id="add-platform" value={platform} onChange={(e) => setPlatform(e.target.value)} placeholder="如 京东" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="add-value">价值/价格</label>
            <input {...FIELDS.addDeal.valueLabel} id="add-value" value={valueLabel} onChange={(e) => setValueLabel(e.target.value)} placeholder="如 免费领取 / 约20元" className={inputCls} />
          </div>
        </div>

        <div className="mt-3">
          <label className={labelCls} htmlFor="add-title">福利内容 *</label>
          <input {...FIELDS.addDeal.title} id="add-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="如 超级会员25个月低价" className={inputCls} />
        </div>
        <div className="mt-3">
          <label className={labelCls} htmlFor="add-detail">补充说明</label>
          <textarea {...FIELDS.addDeal.detail} id="add-detail" value={detail} onChange={(e) => setDetail(e.target.value)} rows={2} className={inputCls} />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls} htmlFor="add-claim">领取方式</label>
            <input {...FIELDS.addDeal.claimMethod} id="add-claim" value={claimMethod} onChange={(e) => setClaimMethod(e.target.value)} placeholder="如 活动页领取" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="add-code">口令/兑换码</label>
            <input {...FIELDS.addDeal.code} id="add-code" value={code} onChange={(e) => setCode(e.target.value)} className={inputCls} />
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls} htmlFor="add-condition">领取条件</label>
            <input {...FIELDS.addDeal.condition} id="add-condition" value={condition} onChange={(e) => setCondition(e.target.value)} placeholder="绑卡/续费/邀请等，无则留空" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="add-region">适用地区</label>
            <input {...FIELDS.addDeal.region} id="add-region" value={region} onChange={(e) => setRegion(e.target.value)} placeholder="全国 / 广东 / 其他省份" className={inputCls} />
          </div>
        </div>
        <div className="mt-3">
          <label className={labelCls} htmlFor="add-source">来源链接</label>
          <input {...FIELDS.addDeal.sourceUrl} id="add-source" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://…" inputMode="url" className={inputCls} />
        </div>
        <div className="mt-3 flex items-end gap-3">
          <div className="flex-1">
            <label className={labelCls} htmlFor="add-expires">截止日期</label>
            <input id="add-expires" aria-label="截止日期" type="date" value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} disabled={isPermanent} className={inputCls} />
          </div>
          <label className="flex items-center gap-2 pb-2.5 text-sm font-semibold">
            <input type="checkbox" aria-label="长期有效" checked={isPermanent} onChange={(e) => setIsPermanent(e.target.checked)} className="h-5 w-5" />
            长期有效
          </label>
        </div>

        {error && <p role="alert" className="mt-3 rounded-xl bg-[var(--red-bg)] px-3 py-2 text-sm text-[var(--red)]">{error}</p>}
        <button type="submit" disabled={add.isPending} className="mt-4 w-full rounded-2xl bg-[var(--accent)] py-3 text-base font-bold text-white disabled:opacity-60">
          {add.isPending ? "保存中…" : "保存到情报站"}
        </button>
      </form>
    </div>
  );
}
