create table if not exists app_config(
 id int primary key default 1,
 is_configured boolean default false,
 access_pin text,
 pin_hint text,
 is_girlfriend boolean default false,
 official_date timestamptz,
 data jsonb default '{}'::jsonb,
 created_at timestamptz default now()
);
insert into app_config(id) values(1) on conflict do nothing;

create table if not exists cartas(id uuid primary key default gen_random_uuid(), titulo text, cuerpo text, autor text, created_at timestamptz default now());
create table if not exists recuerdos(id uuid primary key default gen_random_uuid(), url text, fecha date, pie text, created_at timestamptz default now());
create table if not exists lugares(id uuid primary key default gen_random_uuid(), titulo text, fecha date, nota text, lat double precision, lng double precision, created_at timestamptz default now());
create table if not exists vales(id uuid primary key default gen_random_uuid(), texto text, canjeado_at timestamptz, created_at timestamptz default now());
create table if not exists citas(id uuid primary key default gen_random_uuid(), titulo text, fecha date, hecha boolean default false, foto_url text, created_at timestamptz default now());

do $$ declare t text; begin
 foreach t in array array['app_config','cartas','recuerdos','lugares','vales','citas'] loop
  execute format('alter table %I enable row level security',t);
  execute format('drop policy if exists open_%1$s on %1$I',t);
  execute format('create policy open_%1$s on %1$I for all to anon using (true) with check (true)',t);
 end loop;
end $$;

insert into storage.buckets(id,name,public) values('fotos','fotos',true),('audio','audio',true) on conflict do nothing;
drop policy if exists open_storage on storage.objects;
create policy open_storage on storage.objects for all to anon
 using (bucket_id in ('fotos','audio')) with check (bucket_id in ('fotos','audio'));
