-- ════════════════════════════════════════════════════════════════════════════
--  supabase/set-poster.sql — point the event at its poster
--
--  Run this ONCE in the Supabase SQL Editor, AFTER uploading the poster:
--
--    1. Supabase Dashboard → Storage → "posters" bucket
--    2. Upload supabase/posters/boiler-room-xmas.jpg
--    3. Right-click the file → Copy public URL  (or click the file and copy)
--    4. Paste that URL between the quotes below, run this file.
--
--  The site, the payment flow and the generated passes pick the poster up
--  within a minute (pass poster cache is 10 minutes).
-- ════════════════════════════════════════════════════════════════════════════

update public.events
set poster_url = 'https://<PROJECT_REF>.supabase.co/storage/v1/object/public/posters/boiler-room-xmas.jpg'
where slug = 'boiler-room-xmas';
