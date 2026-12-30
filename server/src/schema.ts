import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

// 七大类（参考视频版羊毛空间）：购物 / AI / VIP / 生活 / 银行 / 游戏 / 出行
export const CATEGORIES = [
  "shopping",
  "ai",
  "vip",
  "life",
  "bank",
  "game",
  "travel",
] as const;
export type Category = (typeof CATEGORIES)[number];

// 旧大类字段保留兼容存量数据，界面不再使用
export const SCOPES = ["life", "intl"] as const;
export type Scope = (typeof SCOPES)[number];

// 等级：S=免费/近免费+官方核实+简单易领；A=大额优惠或官方核实但有条件；B=社区线索/条件复杂/价值一般。未核实最高 B。
export const GRADES = ["S", "A", "B"] as const;
export type Grade = (typeof GRADES)[number];

// 核实状态：official=官方核实，multi=多源一致，community=社区线索未核实
export const VERIFY_LEVELS = ["official", "multi", "community"] as const;
export type VerifyLevel = (typeof VERIFY_LEVELS)[number];

export const deals = sqliteTable("deals", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  dedupeKey: text("dedupe_key").notNull().unique(),
  category: text("category", { enum: CATEGORIES }).notNull(),
  scope: text("scope", { enum: SCOPES }).notNull().default("life"),
  platform: text("platform").notNull(),
  title: text("title").notNull(),
  detail: text("detail").notNull().default(""),
  valueLabel: text("value_label").notNull().default(""),
  claimMethod: text("claim_method").notNull().default(""),
  code: text("code"),
  condition: text("condition").notNull().default(""),
  sourceUrl: text("source_url").notNull().default(""),
  sourceName: text("source_name").notNull().default(""),
  verified: integer("verified", { mode: "boolean" }).notNull().default(false),
  isHot: integer("is_hot", { mode: "boolean" }).notNull().default(false),
  isPermanent: integer("is_permanent", { mode: "boolean" }).notNull().default(false),
  expiresOn: text("expires_on"),
  expired: integer("expired", { mode: "boolean" }).notNull().default(false),
  origin: text("origin", { enum: ["search", "manual"] }).notNull().default("search"),
  isFavorite: integer("is_favorite", { mode: "boolean" }).notNull().default(false),
  isClaimed: integer("is_claimed", { mode: "boolean" }).notNull().default(false),
  grade: text("grade", { enum: GRADES }).notNull().default("B"),
  region: text("region").notNull().default(""),
  verifyLevel: text("verify_level", { enum: VERIFY_LEVELS }).notNull().default("community"),
  imageUrl: text("image_url").notNull().default(""),
  imageBlobKey: text("image_blob_key"),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
  isStudent: integer("is_student", { mode: "boolean" }).notNull().default(false),
  sourceCount: integer("source_count").notNull().default(1),
  firstSeenAt: integer("first_seen_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// 每个数据源上次抓取的成功/失败状态（主页「来源状态」展开区如实展示）
export const sourceStatus = sqliteTable("source_status", {
  name: text("name").primaryKey(),
  ok: integer("ok", { mode: "boolean" }).notNull().default(true),
  detail: text("detail").notNull().default(""),
  checkedAt: integer("checked_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
