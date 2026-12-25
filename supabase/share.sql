-- Chia sẻ từng trận cho người ngoài tuyến: xem / bình luận / chỉnh sửa.
-- Chạy SAU schema.sql, trong Supabase → SQL Editor. Chạy lại nhiều lần được. Chỉ thêm quyền mới, không đổi quyền cũ.

create table if not exists game_shares (
  game_id uuid not null references games on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role text not null check (role in ('view','comment','edit')),
  created_by uuid default auth.uid() references auth.users on delete set null,
  created_at timestamptz not null default now(),
  primary key (game_id, user_id)
);
create table if not exists game_share_links (
  token text primary key default replace(gen_random_uuid()::text, '-', ''),
  game_id uuid not null references games on delete cascade,
  role text not null check (role in ('view','comment','edit')),
  created_at timestamptz not null default now(),
  unique (game_id, role)
);
alter table game_shares enable row level security;
alter table game_share_links enable row level security;

-- Quyền được chia sẻ của tôi trên một trận (null nếu không có). Gói của đơn vị hết hạn thì "sửa" chỉ còn "bình luận".
create or replace function my_share(gid uuid) returns text
language sql security definer stable set search_path = public as $$
  select case when s.role = 'edit' and not org_active(org_of_squad(g.squad_id)) then 'comment' else s.role end
  from game_shares s join games g on g.id = s.game_id
  where s.game_id = gid and s.user_id = auth.uid()
$$;
create or replace function share_squad(sid uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from game_shares s join games g on g.id = s.game_id where g.squad_id = sid and s.user_id = auth.uid())
$$;
-- Người chỉ xem / bình luận chỉ thấy cầu thủ có trong trận đó. Người được sửa thấy cả danh sách tuyến để gắn vào tình huống.
create or replace function share_player(pid uuid, sid uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (
    select 1 from game_shares s join games g on g.id = s.game_id
    where s.user_id = auth.uid() and g.squad_id = sid and (
      s.role = 'edit'
      or exists (select 1 from clips c join clip_players cp on cp.clip_id = c.id where c.game_id = g.id and cp.player_id = pid)
      or exists (select 1 from game_players gp where gp.game_id = g.id and gp.player_id = pid)))
$$;
-- Tên hiển thị: người được chia sẻ thấy tên người đã đánh dấu / bình luận / chia sẻ; bên chia sẻ thấy tên người nhận.
create or replace function share_profile(uid uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from game_shares s join games g on g.id = s.game_id where s.user_id = uid and is_editor(g.squad_id))
      or exists (
        select 1 from game_shares s where s.user_id = auth.uid() and (
          s.created_by = uid
          or exists (select 1 from clips c where c.game_id = s.game_id and c.author = uid)
          or exists (select 1 from clips c join comments m on m.clip_id = c.id where c.game_id = s.game_id and m.author = uid)))
$$;

drop policy if exists game_shares_read on game_shares;
drop policy if exists game_shares_update on game_shares;
drop policy if exists game_shares_delete on game_shares;
create policy game_shares_read on game_shares for select to authenticated using (user_id = auth.uid() or is_editor(squad_of_game(game_id)));
create policy game_shares_update on game_shares for update to authenticated
  using (is_editor(squad_of_game(game_id))) with check (is_editor(squad_of_game(game_id)));
create policy game_shares_delete on game_shares for delete to authenticated using (user_id = auth.uid() or is_editor(squad_of_game(game_id)));
drop policy if exists game_share_links_all on game_share_links;
create policy game_share_links_all on game_share_links for all to authenticated
  using (is_editor(squad_of_game(game_id))) with check (is_editor(squad_of_game(game_id)));

-- ---------- Quyền đọc ----------
drop policy if exists games_shared on games;
create policy games_shared on games for select to authenticated using (my_share(id) is not null);
drop policy if exists squads_shared on squads;
create policy squads_shared on squads for select to authenticated using (share_squad(id));
-- Không mở bảng orgs: trong đó có mã đơn vị, ai đọc được là tự vào đơn vị được.
drop policy if exists orgs_shared on orgs;
drop function if exists share_org(uuid);
drop policy if exists players_shared on players;
create policy players_shared on players for select to authenticated using (share_player(id, squad_id));
drop policy if exists profiles_shared on profiles;
create policy profiles_shared on profiles for select to authenticated using (share_profile(id));
drop policy if exists game_videos_shared on game_videos;
create policy game_videos_shared on game_videos for select to authenticated using (my_share(game_id) is not null);
drop policy if exists clips_shared on clips;
create policy clips_shared on clips for select to authenticated using (my_share(game_id) is not null);
drop policy if exists clip_players_shared on clip_players;
create policy clip_players_shared on clip_players for select to authenticated using (my_share((select game_id from clips where id = clip_id)) is not null);
drop policy if exists comments_shared on comments;
create policy comments_shared on comments for select to authenticated using (my_share((select game_id from clips where id = clip_id)) is not null);
drop policy if exists playlists_shared on playlists;
create policy playlists_shared on playlists for select to authenticated using (my_share(game_id) is not null);
drop policy if exists game_players_shared on game_players;
create policy game_players_shared on game_players for select to authenticated using (my_share(game_id) is not null);
drop policy if exists stat_events_shared on stat_events;
create policy stat_events_shared on stat_events for select to authenticated using (my_share(game_id) is not null);
drop policy if exists lineup_events_shared on lineup_events;
create policy lineup_events_shared on lineup_events for select to authenticated using (my_share(game_id) is not null);

-- ---------- Bình luận ----------
drop policy if exists comments_shared_insert on comments;
create policy comments_shared_insert on comments for insert to authenticated
  with check (author = auth.uid() and my_share((select game_id from clips where id = clip_id)) in ('comment','edit'));

-- ---------- Chỉnh sửa (không được xoá trận, chuyển tuyến hay chia sẻ tiếp) ----------
drop policy if exists games_shared_update on games;
create policy games_shared_update on games for update to authenticated using (my_share(id) = 'edit') with check (my_share(id) = 'edit');
do $$
declare t text;
begin
  foreach t in array array['game_videos','clips','playlists','game_players','stat_events','lineup_events'] loop
    execute format('drop policy if exists %I on %I', t || '_shared_edit', t);
    execute format('create policy %I on %I for all to authenticated using (my_share(game_id) = ''edit'') with check (my_share(game_id) = ''edit'')', t || '_shared_edit', t);
  end loop;
end $$;
drop policy if exists clip_players_shared_edit on clip_players;
create policy clip_players_shared_edit on clip_players for all to authenticated
  using (my_share((select game_id from clips where id = clip_id)) = 'edit')
  with check (my_share((select game_id from clips where id = clip_id)) = 'edit');

create or replace function games_keep_squad() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.squad_id <> old.squad_id and auth.uid() is not null and not is_editor(old.squad_id) then
    raise exception 'Chỉ người của tuyến mới chuyển được trận sang tuyến khác.';
  end if;
  return new;
end $$;
drop trigger if exists games_keep_squad_trg on games;
create trigger games_keep_squad_trg before update of squad_id on games for each row execute function games_keep_squad();

-- ---------- Mời theo tên đăng nhập / email, và nhận link ----------
create or replace function share_game(p_game uuid, p_email text, p_role text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  if not is_editor(squad_of_game(p_game)) then raise exception 'Bạn không có quyền chia sẻ trận này.'; end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email));
  if uid is null then raise exception 'Chưa có tài khoản này. Hãy gửi link chia sẻ để họ đăng ký rồi mở.'; end if;
  if uid = auth.uid() then raise exception 'Đây là tài khoản của chính bạn.'; end if;
  insert into game_shares (game_id, user_id, role) values (p_game, uid, p_role)
    on conflict (game_id, user_id) do update set role = excluded.role;
end $$;
-- Mở link: nhận quyền của link (không hạ quyền đang cao hơn). Trả về trận cần mở, null nếu link đã bị tắt.
create or replace function claim_share(p_token text) returns uuid
language plpgsql security definer set search_path = public as $$
declare l game_share_links%rowtype;
begin
  if auth.uid() is null then return null; end if;
  select * into l from game_share_links where token = p_token;
  if not found then return null; end if;
  if not is_member(squad_of_game(l.game_id)) then
    insert into game_shares (game_id, user_id, role, created_by) values (l.game_id, auth.uid(), l.role, null)
      on conflict (game_id, user_id) do update set role = excluded.role
      where array_position(array['view','comment','edit'], excluded.role) > array_position(array['view','comment','edit'], game_shares.role);
  end if;
  return l.game_id;
end $$;
revoke all on function share_game(uuid, text, text), claim_share(text) from public, anon;
grant execute on function share_game(uuid, text, text), claim_share(text) to authenticated;
grant select, insert, update, delete on game_shares, game_share_links to authenticated;

notify pgrst, 'reload schema';
