ALTER TABLE deals ADD COLUMN scope TEXT NOT NULL DEFAULT 'life';
--> statement-breakpoint
UPDATE deals SET scope = 'intl' WHERE category IN ('ai', 'game')
  OR platform LIKE '%Trip.com%'
  OR platform LIKE '%WonderFox%'
  OR platform LIKE '%Zed%'
  OR platform LIKE '%阿里云%';
