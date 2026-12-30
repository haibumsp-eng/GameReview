-- Nút "Open" trong Live Stats: cột ghi cú ném không bị kèm. Chạy một lần trong Supabase → SQL Editor. Chạy lại nhiều lần được.
alter table stat_events add column if not exists open_look boolean not null default false;
notify pgrst, 'reload schema';
