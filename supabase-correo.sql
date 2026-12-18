-- =====================================================================
-- CORREO: los avisos de todo lo que pasa (comentarios, hilos, mensajes, reacciones, críticas nuevas)
-- + suscripciones para los avisos en el teléfono.
-- Pegalo en Supabase → SQL Editor → Run (después de supabase-reacciones.sql). Se puede correr más de una vez.
--
-- Los avisos los crea la base de datos sola (con triggers) cuando pasa algo: la página no tiene que hacer nada.
-- Cada persona ve solo sus avisos.
-- =====================================================================

-- 1) El correo
create table if not exists public.inbox (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,     -- quien lo recibe
  actor_id    uuid references auth.users(id) on delete set null,            -- quien lo causó
  kind        text not null check (kind in ('comment','thread_open','thread_msg','reaction','critique','test')),
  title       text not null,
  body        text not null default '',
  taste_id    uuid,                                                          -- crítica relacionada (sin vínculo duro: el aviso queda aunque se borre la crítica)
  comment_id  uuid,
  created_at  timestamptz not null default now(),
  read_at     timestamptz
);
create index if not exists inbox_user_created_idx on public.inbox (user_id, created_at desc);

alter table public.inbox enable row level security;

drop policy if exists inbox_select on public.inbox;
create policy inbox_select on public.inbox for select to authenticated using (user_id = auth.uid());

drop policy if exists inbox_update on public.inbox;
create policy inbox_update on public.inbox for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists inbox_delete on public.inbox;
create policy inbox_delete on public.inbox for delete to authenticated using (user_id = auth.uid());
-- (No hay política de insert: nadie puede crear avisos desde la página, solo los triggers de abajo.)

-- Del aviso solo se puede marcar que se leyó
create or replace function public.inbox_only_read() returns trigger
language plpgsql as $$
begin
  if new.id is distinct from old.id or new.user_id is distinct from old.user_id or new.actor_id is distinct from old.actor_id
     or new.kind is distinct from old.kind or new.title is distinct from old.title or new.body is distinct from old.body
     or new.taste_id is distinct from old.taste_id or new.comment_id is distinct from old.comment_id
     or new.created_at is distinct from old.created_at then
    raise exception 'Del aviso solo se puede marcar que se leyó';
  end if;
  if old.read_at is not null then new.read_at := old.read_at;
  elsif new.read_at is not null then new.read_at := now();
  end if;
  return new;
end $$;
drop trigger if exists inbox_only_read on public.inbox;
create trigger inbox_only_read before update on public.inbox for each row execute function public.inbox_only_read();

-- 2) Suscripciones para los avisos en el teléfono (una por dispositivo)
create table if not exists public.push_subs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  user_agent  text,
  created_at  timestamptz not null default now()
);
alter table public.push_subs enable row level security;

drop policy if exists push_subs_select on public.push_subs;
create policy push_subs_select on public.push_subs for select to authenticated using (user_id = auth.uid());
drop policy if exists push_subs_insert on public.push_subs;
create policy push_subs_insert on public.push_subs for insert to authenticated with check (user_id = auth.uid());
drop policy if exists push_subs_update on public.push_subs;
create policy push_subs_update on public.push_subs for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists push_subs_delete on public.push_subs;
create policy push_subs_delete on public.push_subs for delete to authenticated using (user_id = auth.uid());

-- 3) Ayudas
create or replace function public.other_user(u uuid) returns uuid
language sql immutable as $$
  select case u
    when 'd001feef-f14d-4e4e-87f6-7382ad4cf4ef'::uuid then '5f2c53cd-b7ae-4652-9e5f-bdc26b825574'::uuid
    when '5f2c53cd-b7ae-4652-9e5f-bdc26b825574'::uuid then 'd001feef-f14d-4e4e-87f6-7382ad4cf4ef'::uuid
  end
$$;

create or replace function public.display_name_of(u uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select nullif(btrim(p.display_name), '') from public.profiles p where p.user_id = u), 'Tu pareja')
$$;

create or replace function public.snip(t text, n int) returns text
language sql immutable as $$
  select case when char_length(regexp_replace(coalesce(t, ''), '\s+', ' ', 'g')) > n
              then left(regexp_replace(coalesce(t, ''), '\s+', ' ', 'g'), n) || '…'
              else regexp_replace(coalesce(t, ''), '\s+', ' ', 'g') end
$$;

-- 4) Qué genera un aviso
-- 4a) Alguien comentó tu crítica
create or replace function public.inbox_on_comment() returns trigger
language plpgsql security definer set search_path = public as $$
declare owner uuid; ttl text;
begin
  select user_id, title into owner, ttl from public.tastes where id = new.taste_id;
  if owner is null or owner = new.user_id then return new; end if;
  insert into public.inbox (user_id, actor_id, kind, title, body, taste_id, comment_id)
  values (owner, new.user_id, 'comment', 'Nuevo comentario en «' || ttl || '»',
          public.display_name_of(new.user_id) || ' comentó: ' || public.snip(new.body, 140), new.taste_id, new.id);
  return new;
end $$;
drop trigger if exists inbox_comment on public.taste_comments;
create trigger inbox_comment after insert on public.taste_comments for each row execute function public.inbox_on_comment();

-- 4b) Abrieron un hilo sobre tu comentario
create or replace function public.inbox_on_thread_open() returns trigger
language plpgsql security definer set search_path = public as $$
declare owner uuid; ttl text;
begin
  select user_id, title into owner, ttl from public.tastes where id = new.taste_id;
  if owner is null or owner = new.user_id then return new; end if;
  insert into public.inbox (user_id, actor_id, kind, title, body, taste_id, comment_id)
  values (new.user_id, owner, 'thread_open', 'Abrieron un hilo en «' || ttl || '»',
          public.display_name_of(owner) || ' quiere charlar sobre tu comentario: ' || public.snip(new.body, 120), new.taste_id, new.id);
  return new;
end $$;
drop trigger if exists inbox_thread_open on public.taste_comments;
create trigger inbox_thread_open after update of thread_open on public.taste_comments
  for each row when (new.thread_open and not old.thread_open) execute function public.inbox_on_thread_open();

-- 4c) Mensaje nuevo en un hilo (los sin leer del mismo hilo se juntan en un solo aviso del correo)
create or replace function public.inbox_on_thread_msg() returns trigger
language plpgsql security definer set search_path = public as $$
declare cuser uuid; owner uuid; ttl text; tid uuid; recipient uuid; cnt int;
begin
  select c.user_id, t.user_id, t.title, c.taste_id into cuser, owner, ttl, tid
    from public.taste_comments c join public.tastes t on t.id = c.taste_id where c.id = new.comment_id;
  if cuser is null then return new; end if;
  recipient := case when new.user_id = cuser then owner else cuser end;
  if recipient is null or recipient = new.user_id then return new; end if;
  delete from public.inbox where user_id = recipient and comment_id = new.comment_id and kind = 'thread_msg' and read_at is null;
  select count(*) into cnt from public.taste_thread_msgs m where m.comment_id = new.comment_id and m.user_id = new.user_id and m.seen_at is null;
  insert into public.inbox (user_id, actor_id, kind, title, body, taste_id, comment_id)
  values (recipient, new.user_id, 'thread_msg', 'Mensaje nuevo en «' || ttl || '»',
          case when cnt > 1 then '(' || cnt || ' mensajes nuevos) ' else '' end || public.display_name_of(new.user_id) || ': ' || public.snip(new.body, 140),
          tid, new.comment_id);
  return new;
end $$;
drop trigger if exists inbox_thread_msg on public.taste_thread_msgs;
create trigger inbox_thread_msg after insert on public.taste_thread_msgs for each row execute function public.inbox_on_thread_msg();

-- 4d) Reaccionaron a tu mensaje
create or replace function public.inbox_on_reaction() returns trigger
language plpgsql security definer set search_path = public as $$
declare mauthor uuid; mbody text; cid uuid; tid uuid; ttl text;
begin
  select m.user_id, m.body, m.comment_id, c.taste_id, t.title into mauthor, mbody, cid, tid, ttl
    from public.taste_thread_msgs m
    join public.taste_comments c on c.id = m.comment_id
    join public.tastes t on t.id = c.taste_id
   where m.id = new.msg_id;
  if mauthor is null or mauthor = new.user_id then return new; end if;
  insert into public.inbox (user_id, actor_id, kind, title, body, taste_id, comment_id)
  values (mauthor, new.user_id, 'reaction', public.display_name_of(new.user_id) || ' reaccionó ' || new.emoji || ' a tu mensaje',
          'En «' || ttl || '»: ' || public.snip(mbody, 80), tid, cid);
  return new;
end $$;
drop trigger if exists inbox_reaction on public.taste_thread_reactions;
create trigger inbox_reaction after insert or update of emoji on public.taste_thread_reactions
  for each row execute function public.inbox_on_reaction();

-- 4e) Crítica nueva del otro
create or replace function public.inbox_on_critique() returns trigger
language plpgsql security definer set search_path = public as $$
declare recipient uuid;
begin
  recipient := public.other_user(new.user_id);
  if recipient is null then return new; end if;
  insert into public.inbox (user_id, actor_id, kind, title, body, taste_id)
  values (recipient, new.user_id, 'critique', public.display_name_of(new.user_id) || ' escribió una crítica nueva',
          '«' || new.title || '» · ' || replace(trim_scale(new.stars)::text, '.', ',') || ' de 5', new.id);
  return new;
end $$;
drop trigger if exists inbox_critique on public.tastes;
create trigger inbox_critique after insert on public.tastes for each row execute function public.inbox_on_critique();

-- 5) Aviso de prueba (botón "Enviar aviso de prueba" del Correo): llega al correo y al teléfono
create or replace function public.test_notification() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Primero entrá con tu cuenta'; end if;
  insert into public.inbox (user_id, actor_id, kind, title, body)
  values (auth.uid(), auth.uid(), 'test', 'Aviso de prueba', 'Si ves esto en el teléfono, los avisos funcionan 💜');
end $$;

-- Las funciones de los triggers no se llaman desde la página; solo la de prueba
revoke all on function public.inbox_on_comment(), public.inbox_on_thread_open(), public.inbox_on_thread_msg(),
  public.inbox_on_reaction(), public.inbox_on_critique(), public.test_notification() from public, anon, authenticated;
grant execute on function public.test_notification() to authenticated;
