ALTER TABLE deals ADD COLUMN grade TEXT NOT NULL DEFAULT 'B';
--> statement-breakpoint
ALTER TABLE deals ADD COLUMN region TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE deals ADD COLUMN verify_level TEXT NOT NULL DEFAULT 'community';
--> statement-breakpoint
ALTER TABLE deals ADD COLUMN image_url TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE deals ADD COLUMN image_blob_key TEXT;
--> statement-breakpoint
ALTER TABLE deals ADD COLUMN expires_at INTEGER;
--> statement-breakpoint
ALTER TABLE deals ADD COLUMN is_student INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE deals ADD COLUMN source_count INTEGER NOT NULL DEFAULT 1;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS source_status (
  name TEXT PRIMARY KEY,
  ok INTEGER NOT NULL DEFAULT 1,
  detail TEXT NOT NULL DEFAULT '',
  checked_at INTEGER NOT NULL
);
--> statement-breakpoint
UPDATE deals SET category = CASE
  WHEN platform LIKE '%腾讯视频%' OR platform LIKE '%爱奇艺%' OR platform LIKE '%优酷%'
    OR platform LIKE '%哔哩%' OR platform LIKE '%B站%' OR platform LIKE '%网易云%'
    OR platform LIKE '%QQ音乐%' OR platform LIKE '%芒果%' OR platform LIKE '%喜马拉雅%'
    OR platform LIKE '%WPS%' OR platform LIKE '%百度网盘%' OR platform LIKE '%夸克%'
    OR platform LIKE '%迅雷%' OR title LIKE '%影音会员%' OR title LIKE '%视频会员%'
    OR title LIKE '%音乐会员%'
  THEN 'vip' ELSE 'ai' END
WHERE category = 'trial';
--> statement-breakpoint
UPDATE deals SET category = 'shopping' WHERE category = 'dianshang';
--> statement-breakpoint
UPDATE deals SET category = 'life' WHERE category = 'waimai';
--> statement-breakpoint
UPDATE deals SET verify_level = CASE WHEN verified = 1 AND (code IS NULL OR code = '') THEN 'official' ELSE 'community' END;
--> statement-breakpoint
UPDATE deals SET is_student = 1 WHERE title LIKE '%学生%' OR detail LIKE '%学生%' OR condition LIKE '%学生%';
--> statement-breakpoint
UPDATE deals SET region = CASE
  WHEN title LIKE '%广东%' OR detail LIKE '%广东%' OR condition LIKE '%广东%'
    OR title LIKE '%广州%' OR detail LIKE '%广州%' OR title LIKE '%深圳%' THEN '广东'
  WHEN title LIKE '%全国%' OR detail LIKE '%全国%' THEN '全国'
  WHEN title LIKE '%兰州%' OR detail LIKE '%兰州%' OR title LIKE '%甘肃%' OR detail LIKE '%甘肃%' THEN '甘肃'
  WHEN title LIKE '%黑龙江%' OR detail LIKE '%黑龙江%' OR title LIKE '%哈尔滨%' THEN '黑龙江'
  WHEN title LIKE '%北京%' OR detail LIKE '%北京%' THEN '北京'
  WHEN title LIKE '%上海%' OR detail LIKE '%上海%' THEN '上海'
  WHEN title LIKE '%浙江%' OR detail LIKE '%浙江%' OR title LIKE '%杭州%' THEN '浙江'
  WHEN title LIKE '%江苏%' OR detail LIKE '%江苏%' OR title LIKE '%南京%' THEN '江苏'
  WHEN title LIKE '%四川%' OR detail LIKE '%四川%' OR title LIKE '%成都%' THEN '四川'
  WHEN title LIKE '%湖北%' OR detail LIKE '%湖北%' OR title LIKE '%武汉%' THEN '湖北'
  WHEN title LIKE '%湖南%' OR detail LIKE '%湖南%' OR title LIKE '%长沙%' THEN '湖南'
  WHEN title LIKE '%山东%' OR detail LIKE '%山东%' THEN '山东'
  WHEN title LIKE '%河南%' OR detail LIKE '%河南%' THEN '河南'
  WHEN title LIKE '%河北%' OR detail LIKE '%河北%' THEN '河北'
  WHEN title LIKE '%陕西%' OR detail LIKE '%陕西%' OR title LIKE '%西安%' THEN '陕西'
  WHEN title LIKE '%重庆%' OR detail LIKE '%重庆%' THEN '重庆'
  WHEN title LIKE '%天津%' OR detail LIKE '%天津%' THEN '天津'
  WHEN title LIKE '%福建%' OR detail LIKE '%福建%' THEN '福建'
  WHEN title LIKE '%安徽%' OR detail LIKE '%安徽%' THEN '安徽'
  WHEN title LIKE '%江西%' OR detail LIKE '%江西%' THEN '江西'
  WHEN title LIKE '%辽宁%' OR detail LIKE '%辽宁%' THEN '辽宁'
  WHEN title LIKE '%吉林%' OR detail LIKE '%吉林%' THEN '吉林'
  WHEN title LIKE '%云南%' OR detail LIKE '%云南%' THEN '云南'
  WHEN title LIKE '%贵州%' OR detail LIKE '%贵州%' THEN '贵州'
  WHEN title LIKE '%广西%' OR detail LIKE '%广西%' THEN '广西'
  WHEN title LIKE '%海南%' OR detail LIKE '%海南%' THEN '海南'
  WHEN title LIKE '%山西%' OR detail LIKE '%山西%' THEN '山西'
  WHEN title LIKE '%内蒙古%' OR detail LIKE '%内蒙古%' THEN '内蒙古'
  WHEN title LIKE '%新疆%' OR detail LIKE '%新疆%' THEN '新疆'
  WHEN title LIKE '%西藏%' OR detail LIKE '%西藏%' THEN '西藏'
  WHEN title LIKE '%青海%' OR detail LIKE '%青海%' THEN '青海'
  WHEN title LIKE '%宁夏%' OR detail LIKE '%宁夏%' THEN '宁夏'
  ELSE '' END;
--> statement-breakpoint
UPDATE deals SET grade = CASE
  WHEN verify_level = 'official' AND condition = ''
    AND (is_hot = 1 OR is_permanent = 1 OR value_label LIKE '%免费%' OR title LIKE '%免费%') THEN 'S'
  WHEN verify_level = 'official' THEN 'A'
  ELSE 'B' END;
--> statement-breakpoint
UPDATE deals SET expires_at = (unixepoch(expires_on) + 57599) * 1000 WHERE expires_on IS NOT NULL;
