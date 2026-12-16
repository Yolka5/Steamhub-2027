-- The first clip's untouched phone file, kept on the workshop PC ("ws:" path) next to the shrunk
-- 720p copy in video_path (SERVER.md step 2). Later clips keep theirs in more_videos[].original.
alter table public.prototype_tests add column if not exists video_original text;
