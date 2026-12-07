create table if not exists app_config(id int primary key default 1, access_pin text, pin_hint text, audio_url text, song_title text, letter text, letter_sign text, met_date timestamptz, is_girlfriend boolean default false, official_date timestamptz, created_at timestamptz default now());
create table if not exists cartas(id uuid primary key default gen_random_uuid(), titulo text, cuerpo text, created_by text, created_at timestamptz default now());
create table if not exists recuerdos(id uuid primary key default gen_random_uuid(), image_url text, caption text, memory_date date, created_by text, created_at timestamptz default now());
create table if not exists lugares(id uuid primary key default gen_random_uuid(), titulo text, fecha date, nota text, lat double precision, lng double precision, created_by text, created_at timestamptz default now());
create table if not exists vales(id uuid primary key default gen_random_uuid(), texto text, canjeado_at timestamptz, created_by text, created_at timestamptz default now());
create table if not exists citas(id uuid primary key default gen_random_uuid(), titulo text, fecha date, hecha boolean default false, foto_url text, created_by text, created_at timestamptz default now());
create table if not exists latidos(id uuid primary key default gen_random_uuid(), from_user text, to_user text, message text, seen boolean default false, created_at timestamptz default now());
create table if not exists push_subscriptions(id uuid primary key default gen_random_uuid(), user_name text, endpoint text unique, subscription jsonb, created_at timestamptz default now());

-- Por si ya existían tablas de una versión anterior
alter table app_config add column if not exists access_pin text, add column if not exists pin_hint text, add column if not exists audio_url text, add column if not exists song_title text, add column if not exists letter text, add column if not exists letter_sign text, add column if not exists met_date timestamptz, add column if not exists is_girlfriend boolean default false, add column if not exists official_date timestamptz;
alter table cartas add column if not exists titulo text, add column if not exists cuerpo text, add column if not exists created_by text;
alter table recuerdos add column if not exists image_url text, add column if not exists caption text, add column if not exists memory_date date, add column if not exists created_by text;
alter table lugares add column if not exists created_by text;
alter table vales add column if not exists created_by text;
alter table citas add column if not exists created_by text;

insert into app_config(id) values(1) on conflict do nothing;

grant usage on schema public to anon, authenticated;
grant all on all tables in schema public to anon, authenticated;
grant all on all sequences in schema public to anon, authenticated;

do $$ declare t text; begin
 foreach t in array array['app_config','cartas','recuerdos','lugares','vales','citas','latidos','push_subscriptions'] loop
  execute format('alter table %I enable row level security',t);
  execute format('drop policy if exists open_%1$s on %1$I',t);
  execute format('create policy open_%1$s on %1$I for all to anon, authenticated using (true) with check (true)',t);
 end loop;
end $$;

insert into storage.buckets(id,name,public) values('fotos','fotos',true),('audio','audio',true) on conflict (id) do update set public = true;
drop policy if exists open_storage on storage.objects;
create policy open_storage on storage.objects for all to anon, authenticated
 using (bucket_id in ('fotos','audio')) with check (bucket_id in ('fotos','audio'));

do $$ begin alter publication supabase_realtime add table latidos; exception when others then null; end $$;
