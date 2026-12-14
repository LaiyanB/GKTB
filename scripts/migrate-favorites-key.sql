-- 增量迁移：为 favorites 表新增唯一收藏键 favorite_key 与结构化元数据 metadata
-- 保留原有 (user_id, school, major, level, note) 全部字段，兼容存量旧记录与旧客户端。
-- 执行前建议检查是否仍存在旧版 (user_id, school, major) 唯一约束；若存在且影响同校多专业组收藏，可在确认后移除旧约束。

ALTER TABLE favorites
  ADD COLUMN IF NOT EXISTS favorite_key TEXT,
  ADD COLUMN IF NOT EXISTS metadata JSONB;

-- 为已填充 favorite_key 的新记录建立按用户隔离的唯一索引（保留旧记录 favorite_key IS NULL 的兼容性）
CREATE UNIQUE INDEX IF NOT EXISTS favorites_user_favorite_key_uniq
  ON favorites (user_id, favorite_key)
  WHERE favorite_key IS NOT NULL;
