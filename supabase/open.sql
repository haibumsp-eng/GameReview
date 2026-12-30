-- Nối Live Stats với Mổ băng. Chạy trong Supabase → SQL Editor. Chạy lại nhiều lần được.
alter table stat_events add column if not exists open_look boolean not null default false; -- cú ném open
alter table game_videos add column if not exists mark_t0 real;  -- giây "hiệp bắt đầu" trên video đang mổ băng
alter table game_videos add column if not exists stats_t0 real; -- giây "hiệp bắt đầu" theo video người bấm stats đã xem
notify pgrst, 'reload schema';
