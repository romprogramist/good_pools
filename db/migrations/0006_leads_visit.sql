-- 0006_leads_visit.sql
-- Данные о визите к заявке: откуда пришёл клиент и какие страницы смотрел (js/visit-tracker.js).

ALTER TABLE leads ADD COLUMN IF NOT EXISTS visit JSONB;
