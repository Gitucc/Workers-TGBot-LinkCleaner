-- 建表脚本。
CREATE TABLE IF NOT EXISTS adguard_rules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    -- 域名后缀，bilibili.com 同时匹配它的所有子域；全局规则写 global。
    domain TEXT NOT NULL,
    -- URL 路径前缀，例如 "/share/"；为 NULL 时匹配该域名下所有路径。
    path_pattern TEXT,
    -- 参数名；is_regex 为 1 时这里存正则字符串。
    param_name TEXT NOT NULL,
    -- 0 删除参数，1 白名单保护（对应 domain=~example.com 或 @@）。
    rule_type INTEGER DEFAULT 0,
    -- 1 表示 param_name 按正则解析。
    is_regex INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 规则查询按 domain 过滤，索引以 domain 打头。
CREATE INDEX IF NOT EXISTS idx_adguard_lookup ON adguard_rules(domain, path_pattern);

-- 规则更新时先写这张表，最后一次 batch 换到线上表。
CREATE TABLE IF NOT EXISTS adguard_rules_staging (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    domain TEXT NOT NULL,
    path_pattern TEXT,
    param_name TEXT NOT NULL,
    rule_type INTEGER DEFAULT 0,
    is_regex INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 规则更新期间的一行锁，避免两次更新同时重建 staging。
CREATE TABLE IF NOT EXISTS adguard_update_lock (
    id INTEGER PRIMARY KEY,
    locked_at INTEGER NOT NULL
);