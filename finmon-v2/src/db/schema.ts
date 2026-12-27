import {
  bigint,
  boolean,
  date,
  datetime,
  double,
  index,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  text,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";

/** v1 market tables (unchanged columns) */

export const symbol = mysqlTable("symbol", {
  ticker: varchar("ticker", { length: 32 }).primaryKey(),
  name: varchar("name", { length: 255 }).notNull().default(""),
  board: varchar("board", { length: 16 }).notNull().default(""),
  type: varchar("type", { length: 16 }).notNull().default("stock"),
  listed: boolean("listed").notNull().default(true),
});

export const dailyBar = mysqlTable(
  "daily_bar",
  {
    id: int("id").autoincrement().primaryKey(),
    ticker: varchar("ticker", { length: 32 }).notNull(),
    date: date("date", { mode: "string" }).notNull(),
    open: bigint("open", { mode: "number" }).notNull(),
    high: bigint("high", { mode: "number" }).notNull(),
    low: bigint("low", { mode: "number" }).notNull(),
    close: bigint("close", { mode: "number" }).notNull(),
    volume: bigint("volume", { mode: "number" }).notNull().default(0),
    value: bigint("value", { mode: "number" }).notNull().default(0),
    source: varchar("source", { length: 16 }).notNull().default("dnse"),
  },
  (t) => ({
    tickerIdx: index("ix_daily_bar_ticker").on(t.ticker),
    uq: uniqueIndex("uq_daily_bar_ticker_date").on(t.ticker, t.date),
  }),
);

export const quoteSnapshot = mysqlTable("quote_snapshot", {
  ticker: varchar("ticker", { length: 32 }).primaryKey(),
  last: bigint("last", { mode: "number" }).notNull(),
  ref: bigint("ref", { mode: "number" }),
  ceiling: bigint("ceiling", { mode: "number" }),
  floor: bigint("floor", { mode: "number" }),
  time: datetime("time"),
  source: varchar("source", { length: 16 }).notNull().default("dnse"),
});

export const watchlistItem = mysqlTable("watchlist_item", {
  ticker: varchar("ticker", { length: 32 }).primaryKey(),
  position: int("position").notNull().default(0),
});

export const drawing = mysqlTable(
  "drawing",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: varchar("user_id", { length: 36 }),
    ticker: varchar("ticker", { length: 32 }).notNull(),
    tool: varchar("tool", { length: 32 }).notNull(),
    points: json("points").$type<unknown[]>().notNull().default([]),
    style: json("style").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: datetime("created_at").notNull(),
  },
  (t) => ({
    userTicker: index("ix_drawing_user_ticker").on(t.userId, t.ticker),
    tickerIdx: index("ix_drawing_ticker").on(t.ticker),
  }),
);

export const chartNote = mysqlTable(
  "chart_note",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: varchar("user_id", { length: 36 }),
    ticker: varchar("ticker", { length: 32 }).notNull(),
    date: date("date", { mode: "string" }).notNull(),
    price: bigint("price", { mode: "number" }).notNull(),
    text: text("text").notNull().default(""),
  },
  (t) => ({
    userTicker: index("ix_chart_note_user_ticker").on(t.userId, t.ticker),
  }),
);

export const pageNote = mysqlTable("page_note", {
  ticker: varchar("ticker", { length: 32 }).primaryKey(),
  body: text("body").notNull().default(""),
  updatedAt: datetime("updated_at").notNull(),
});

export const pageNoteRevision = mysqlTable(
  "page_note_revision",
  {
    id: int("id").autoincrement().primaryKey(),
    ticker: varchar("ticker", { length: 32 }).notNull(),
    body: text("body").notNull().default(""),
    createdAt: datetime("created_at").notNull(),
  },
  (t) => ({ tickerIdx: index("ix_page_note_revision_ticker").on(t.ticker) }),
);

export const priceAlert = mysqlTable(
  "price_alert",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: varchar("user_id", { length: 36 }),
    ticker: varchar("ticker", { length: 32 }).notNull(),
    op: varchar("op", { length: 8 }).notNull(),
    price: bigint("price", { mode: "number" }).notNull(),
    mode: varchar("mode", { length: 8 }).notNull().default("once"),
    enabled: boolean("enabled").notNull().default(true),
    lastFiredAt: datetime("last_fired_at"),
  },
  (t) => ({
    userIdx: index("ix_price_alert_user").on(t.userId),
    tickerIdx: index("ix_price_alert_ticker").on(t.ticker),
  }),
);

export const alertDelivery = mysqlTable("alert_delivery", {
  id: int("id").autoincrement().primaryKey(),
  alertId: int("alert_id").notNull(),
  sentAt: datetime("sent_at").notNull(),
  telegramOk: boolean("telegram_ok").notNull().default(false),
  payload: text("payload").notNull().default(""),
});

export const ingestWatermark = mysqlTable("ingest_watermark", {
  id: int("id").autoincrement().primaryKey(),
  source: varchar("source", { length: 32 }).notNull(),
  job: varchar("job", { length: 32 }).notNull(),
  asOf: datetime("as_of"),
  status: varchar("status", { length: 16 }).notNull().default("ok"),
  message: text("message").notNull().default(""),
});

export const companyCache = mysqlTable("company_cache", {
  ticker: varchar("ticker", { length: 32 }).primaryKey(),
  payload: json("payload").$type<Record<string, unknown>>().notNull(),
  fetchedAt: datetime("fetched_at").notNull(),
});

export const patternDef = mysqlTable(
  "pattern_def",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: varchar("user_id", { length: 36 }),
    name: varchar("name", { length: 255 }).notNull(),
    kind: varchar("kind", { length: 16 }).notNull().default("lookalike"),
    spec: json("spec").$type<Record<string, unknown>>().notNull(),
    schedule: varchar("schedule", { length: 16 }).notNull().default("daily"),
    enabled: boolean("enabled").notNull().default(true),
  },
  (t) => ({ userIdx: index("ix_pattern_def_user").on(t.userId) }),
);

export const scanRun = mysqlTable(
  "scan_run",
  {
    id: int("id").autoincrement().primaryKey(),
    patternId: int("pattern_id").notNull(),
    startedAt: datetime("started_at").notNull(),
    finishedAt: datetime("finished_at"),
    status: varchar("status", { length: 16 }).notNull(),
    eligibleCount: int("eligible_count").notNull().default(0),
    comparedCount: int("compared_count").notNull().default(0),
    asOf: date("as_of", { mode: "string" }).notNull(),
    referenceCompared: boolean("reference_compared").notNull().default(false),
    request: json("request").$type<Record<string, unknown> | null>(),
  },
  (t) => ({ patternIdx: index("ix_scan_run_pattern_id").on(t.patternId) }),
);

export const scanHit = mysqlTable(
  "scan_hit",
  {
    id: int("id").autoincrement().primaryKey(),
    runId: int("run_id").notNull(),
    patternId: int("pattern_id").notNull(),
    ticker: varchar("ticker", { length: 32 }).notNull(),
    score: double("score").notNull(),
    windowStart: date("window_start", { mode: "string" }).notNull(),
    windowEnd: date("window_end", { mode: "string" }).notNull(),
    swings: json("swings").$type<Record<string, unknown> | null>(),
    state: varchar("state", { length: 16 }),
  },
  (t) => ({
    runIdx: index("ix_scan_hit_run_id").on(t.runId),
    patternIdx: index("ix_scan_hit_pattern_id").on(t.patternId),
  }),
);

export const patternHistoryRun = mysqlTable(
  "pattern_history_run",
  {
    id: int("id").autoincrement().primaryKey(),
    pattern: varchar("pattern", { length: 64 }).notNull(),
    startedAt: datetime("started_at").notNull(),
    finishedAt: datetime("finished_at"),
    status: varchar("status", { length: 16 }).notNull(),
    hitCount: int("hit_count").notNull().default(0),
  },
  (t) => ({ patternIdx: index("ix_pattern_history_run_pattern").on(t.pattern) }),
);

export const patternHistoryHit = mysqlTable(
  "pattern_history_hit",
  {
    id: int("id").autoincrement().primaryKey(),
    runId: int("run_id").notNull(),
    pattern: varchar("pattern", { length: 64 }).notNull(),
    ticker: varchar("ticker", { length: 32 }).notNull(),
    score: double("score").notNull(),
    state: varchar("state", { length: 16 }).notNull(),
    windowStart: date("window_start", { mode: "string" }).notNull(),
    windowEnd: date("window_end", { mode: "string" }).notNull(),
    swings: json("swings").$type<Record<string, unknown>>().notNull(),
    shapeKey: varchar("shape_key", { length: 255 }).notNull(),
    volumeAvg: double("volume_avg"),
    sessionsAfter: int("sessions_after").notNull().default(0),
    isPicked: boolean("is_picked").notNull().default(false),
  },
  (t) => ({
    shapeUq: uniqueIndex("uq_pattern_history_shape").on(t.pattern, t.ticker, t.shapeKey),
    pickedIdx: index("ix_pattern_history_hit_picked").on(t.pattern, t.isPicked),
  }),
);

export const patternVideo = mysqlTable("pattern_video", {
  pattern: varchar("pattern", { length: 64 }).primaryKey(),
  videoId: varchar("video_id", { length: 32 }).notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  channel: varchar("channel", { length: 128 }).notNull().default(""),
});

export const barSync = mysqlTable("bar_sync", {
  ticker: varchar("ticker", { length: 32 }).primaryKey(),
  oldestDate: date("oldest_date", { mode: "string" }),
  newestDate: date("newest_date", { mode: "string" }),
  historyFloor: date("history_floor", { mode: "string" }),
  status: varchar("status", { length: 16 }).notNull().default("pending"),
  lastError: varchar("last_error", { length: 512 }).notNull().default(""),
  updatedAt: datetime("updated_at"),
});

export const paperAccount = mysqlTable("paper_account", {
  id: int("id").primaryKey(),
  cash: bigint("cash", { mode: "number" }).notNull(),
  startingCash: bigint("starting_cash", { mode: "number" }).notNull(),
});

export const paperPosition = mysqlTable("paper_position", {
  ticker: varchar("ticker", { length: 32 }).primaryKey(),
  quantity: int("quantity").notNull(),
  costBasis: bigint("cost_basis", { mode: "number" }).notNull(),
});

export const paperFill = mysqlTable(
  "paper_fill",
  {
    id: int("id").autoincrement().primaryKey(),
    ticker: varchar("ticker", { length: 32 }).notNull(),
    side: varchar("side", { length: 8 }).notNull(),
    quantity: int("quantity").notNull(),
    price: bigint("price", { mode: "number" }).notNull(),
    realizedPnl: bigint("realized_pnl", { mode: "number" }).notNull().default(0),
    cashAfter: bigint("cash_after", { mode: "number" }).notNull(),
    createdAt: datetime("created_at").notNull(),
  },
  (t) => ({ tickerIdx: index("ix_paper_fill_ticker").on(t.ticker) }),
);

/** Better Auth + finmon user fields */

export const user = mysqlTable("user", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  emailVerified: boolean("emailVerified").notNull().default(false),
  image: varchar("image", { length: 512 }),
  createdAt: datetime("createdAt").notNull(),
  updatedAt: datetime("updatedAt").notNull(),
  role: mysqlEnum("role", ["user", "admin"]).notNull().default("user"),
  status: mysqlEnum("status", ["active", "deactivated"]).notNull().default("active"),
  banned: boolean("banned").default(false),
  banReason: text("banReason"),
  banExpires: datetime("banExpires"),
});

export const session = mysqlTable("session", {
  id: varchar("id", { length: 36 }).primaryKey(),
  userId: varchar("userId", { length: 36 }).notNull(),
  token: varchar("token", { length: 255 }).notNull().unique(),
  expiresAt: datetime("expiresAt").notNull(),
  ipAddress: varchar("ipAddress", { length: 64 }),
  userAgent: text("userAgent"),
  createdAt: datetime("createdAt").notNull(),
  updatedAt: datetime("updatedAt").notNull(),
  impersonatedBy: varchar("impersonatedBy", { length: 36 }),
});

export const account = mysqlTable("account", {
  id: varchar("id", { length: 36 }).primaryKey(),
  userId: varchar("userId", { length: 36 }).notNull(),
  accountId: varchar("accountId", { length: 255 }).notNull(),
  providerId: varchar("providerId", { length: 64 }).notNull(),
  accessToken: text("accessToken"),
  refreshToken: text("refreshToken"),
  accessTokenExpiresAt: datetime("accessTokenExpiresAt"),
  refreshTokenExpiresAt: datetime("refreshTokenExpiresAt"),
  scope: text("scope"),
  idToken: text("idToken"),
  password: text("password"),
  createdAt: datetime("createdAt").notNull(),
  updatedAt: datetime("updatedAt").notNull(),
});

export const verification = mysqlTable("verification", {
  id: varchar("id", { length: 36 }).primaryKey(),
  identifier: varchar("identifier", { length: 255 }).notNull(),
  value: varchar("value", { length: 255 }).notNull(),
  expiresAt: datetime("expiresAt").notNull(),
  createdAt: datetime("createdAt"),
  updatedAt: datetime("updatedAt"),
});

export const rateLimit = mysqlTable("rateLimit", {
  id: varchar("id", { length: 36 }).primaryKey(),
  key: varchar("key", { length: 255 }).notNull(),
  count: int("count").notNull().default(0),
  lastRequest: bigint("lastRequest", { mode: "number" }).notNull(),
});

/** Plans */

export const plan = mysqlTable("plan", {
  id: varchar("id", { length: 36 }).primaryKey(),
  slug: varchar("slug", { length: 64 }).notNull().unique(),
  name: varchar("name", { length: 128 }).notNull(),
});

export const planEntitlement = mysqlTable(
  "plan_entitlement",
  {
    id: int("id").autoincrement().primaryKey(),
    planId: varchar("plan_id", { length: 36 }).notNull(),
    key: varchar("key", { length: 64 }).notNull(),
    value: json("value").$type<unknown>().notNull(),
  },
  (t) => ({ planKey: uniqueIndex("uq_plan_entitlement").on(t.planId, t.key) }),
);

export const userPlan = mysqlTable(
  "user_plan",
  {
    userId: varchar("user_id", { length: 36 }).primaryKey(),
    planId: varchar("plan_id", { length: 36 }).notNull(),
    since: datetime("since").notNull(),
  },
);

/** Admin */

export const featureFlag = mysqlTable("feature_flag", {
  key: varchar("key", { length: 64 }).primaryKey(),
  enabled: boolean("enabled").notNull().default(true),
  allowedRoles: json("allowed_roles").$type<string[]>().notNull().default(["user", "admin"]),
  allowedPlans: json("allowed_plans").$type<string[]>().notNull().default([]),
});

export const appConfig = mysqlTable("app_config", {
  key: varchar("key", { length: 64 }).primaryKey(),
  value: json("value").$type<unknown>().notNull(),
  updatedAt: datetime("updated_at").notNull(),
  updatedBy: varchar("updated_by", { length: 36 }),
});

export const jobRun = mysqlTable(
  "job_run",
  {
    id: int("id").autoincrement().primaryKey(),
    job: varchar("job", { length: 32 }).notNull(),
    trigger: varchar("trigger", { length: 16 }).notNull(),
    asOf: date("as_of", { mode: "string" }),
    startedAt: datetime("started_at").notNull(),
    finishedAt: datetime("finished_at"),
    status: varchar("status", { length: 16 }).notNull(),
    message: text("message").notNull().default(""),
    stats: json("stats").$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => ({ jobIdx: index("ix_job_run_job").on(t.job) }),
);

export const jobRequest = mysqlTable(
  "job_request",
  {
    id: int("id").autoincrement().primaryKey(),
    job: varchar("job", { length: 32 }).notNull(),
    payload: json("payload").$type<Record<string, unknown>>().notNull().default({}),
    requestedBy: varchar("requested_by", { length: 36 }),
    createdAt: datetime("created_at").notNull(),
    pickedAt: datetime("picked_at"),
    status: varchar("status", { length: 16 }).notNull().default("pending"),
  },
  (t) => ({ statusIdx: index("ix_job_request_status").on(t.status) }),
);

export const adminAudit = mysqlTable("admin_audit", {
  id: int("id").autoincrement().primaryKey(),
  actorId: varchar("actor_id", { length: 36 }).notNull(),
  action: varchar("action", { length: 64 }).notNull(),
  detail: json("detail").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: datetime("created_at").notNull(),
});

/** Per-user tables */

export const userWatchlistItem = mysqlTable(
  "user_watchlist_item",
  {
    userId: varchar("user_id", { length: 36 }).notNull(),
    ticker: varchar("ticker", { length: 32 }).notNull(),
    position: int("position").notNull().default(0),
  },
  (t) => ({
    pk: uniqueIndex("uq_user_watchlist").on(t.userId, t.ticker),
    userIdx: index("ix_user_watchlist_user").on(t.userId),
  }),
);

export const userPageNote = mysqlTable(
  "user_page_note",
  {
    userId: varchar("user_id", { length: 36 }).notNull(),
    ticker: varchar("ticker", { length: 32 }).notNull(),
    body: text("body").notNull().default(""),
    updatedAt: datetime("updated_at").notNull(),
  },
  (t) => ({ pk: uniqueIndex("uq_user_page_note").on(t.userId, t.ticker) }),
);

export const userPageNoteRevision = mysqlTable(
  "user_page_note_revision",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: varchar("user_id", { length: 36 }).notNull(),
    ticker: varchar("ticker", { length: 32 }).notNull(),
    body: text("body").notNull().default(""),
    createdAt: datetime("created_at").notNull(),
  },
  (t) => ({ userTicker: index("ix_user_page_note_rev").on(t.userId, t.ticker) }),
);

export const userPatternFavorite = mysqlTable(
  "user_pattern_favorite",
  {
    userId: varchar("user_id", { length: 36 }).notNull(),
    patternId: varchar("pattern_id", { length: 64 }).notNull(),
  },
  (t) => ({ pk: uniqueIndex("uq_user_pattern_fav").on(t.userId, t.patternId) }),
);

export const userTelegram = mysqlTable("user_telegram", {
  userId: varchar("user_id", { length: 36 }).primaryKey(),
  chatId: varchar("chat_id", { length: 32 }),
  linkToken: varchar("link_token", { length: 64 }).notNull(),
  linkedAt: datetime("linked_at"),
});

export const patternSubscription = mysqlTable(
  "pattern_subscription",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: varchar("user_id", { length: 36 }).notNull(),
    pattern: varchar("pattern", { length: 64 }).notNull(),
    ticker: varchar("ticker", { length: 32 }),
    createdAt: datetime("created_at").notNull(),
  },
  (t) => ({
    userIdx: index("ix_pattern_sub_user").on(t.userId),
    uq: uniqueIndex("uq_pattern_sub").on(t.userId, t.pattern, t.ticker),
  }),
);