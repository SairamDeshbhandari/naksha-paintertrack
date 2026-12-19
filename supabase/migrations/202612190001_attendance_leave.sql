-- PainterTrack attendance, leave, corrections and private selfie storage.
-- Run in Supabase SQL Editor after confirming the existing attendance table columns.

create table if not exists public.leave_records (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references public.workers(id) on delete restrict,
  leave_date date not null,
  reason text,
  recorded_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique(worker_id, leave_date)
);

create table if not exists public.attendance_corrections (
  id uuid primary key default gen_random_uuid(),
  attendance_id uuid not null references public.attendance(id) on delete cascade,
  old_punch_in timestamptz,
  new_punch_in timestamptz,
  old_punch_out timestamptz,
  new_punch_out timestamptz,
  reason text not null,
  corrected_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

alter table public.leave_records enable row level security;
alter table public.attendance_corrections enable row level security;

 drop policy if exists "Admins manage leave records" on public.leave_records;
 create policy "Admins manage leave records" on public.leave_records
   for all to authenticated using (public.is_admin()) with check (public.is_admin());
 drop policy if exists "Workers read own leave records" on public.leave_records;
 create policy "Workers read own leave records" on public.leave_records
   for select to authenticated using (exists (
     select 1 from public.workers w where w.id=leave_records.worker_id and w.profile_id=auth.uid()
   ));
 drop policy if exists "Admins read attendance corrections" on public.attendance_corrections;
 create policy "Admins read attendance corrections" on public.attendance_corrections
   for select to authenticated using (public.is_admin());

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('attendance-selfies','attendance-selfies',false,2097152,array['image/webp'])
on conflict (id) do update set public=false,file_size_limit=2097152,allowed_mime_types=array['image/webp'];

drop policy if exists "Workers upload own attendance selfies" on storage.objects;
create policy "Workers upload own attendance selfies" on storage.objects
for insert to authenticated with check (
  bucket_id='attendance-selfies' and exists (
    select 1 from public.workers w
    where w.profile_id=auth.uid() and w.id::text=(storage.foldername(name))[1] and w.is_active
  )
);
drop policy if exists "Workers read own attendance selfies" on storage.objects;
create policy "Workers read own attendance selfies" on storage.objects
for select to authenticated using (
  bucket_id='attendance-selfies' and exists (
    select 1 from public.workers w
    where w.profile_id=auth.uid() and w.id::text=(storage.foldername(name))[1]
  )
);
drop policy if exists "Admins manage attendance selfies" on storage.objects;
create policy "Admins manage attendance selfies" on storage.objects
for all to authenticated using (bucket_id='attendance-selfies' and public.is_admin())
with check (bucket_id='attendance-selfies' and public.is_admin());

create or replace function public.worker_punch_in(p_site_id uuid, p_photo_path text)
returns public.attendance language plpgsql security definer set search_path=''
as $$
declare v_worker public.workers%rowtype; v_row public.attendance%rowtype;
begin
 select * into v_worker from public.workers where profile_id=auth.uid() and is_active for update;
 if not found then raise exception 'Active painter account not found'; end if;
 if p_photo_path is null or split_part(p_photo_path,'/',1)<>v_worker.id::text or p_photo_path !~ '\.webp$' then raise exception 'Invalid selfie path'; end if;
 if exists(select 1 from public.attendance where worker_id=v_worker.id and punch_out is null) then raise exception 'You already have an open attendance session'; end if;
 if exists(select 1 from public.leave_records where worker_id=v_worker.id and leave_date=(now() at time zone 'Asia/Kolkata')::date) then raise exception 'You are marked on leave today'; end if;
 if p_site_id is not null and not exists(select 1 from public.sites where id=p_site_id and is_active) then raise exception 'Selected site is unavailable'; end if;
 insert into public.attendance(worker_id,site_id,punch_in,punch_in_photo,attendance_status)
 values(v_worker.id,p_site_id,now(),p_photo_path,'present') returning * into v_row;
 return v_row;
end; $$;

create or replace function public.worker_punch_out(p_photo_path text)
returns public.attendance language plpgsql security definer set search_path=''
as $$
declare v_worker public.workers%rowtype; v_row public.attendance%rowtype; v_now timestamptz:=now();
begin
 select * into v_worker from public.workers where profile_id=auth.uid() and is_active;
 if not found then raise exception 'Active painter account not found'; end if;
 if p_photo_path is null or split_part(p_photo_path,'/',1)<>v_worker.id::text or p_photo_path !~ '\.webp$' then raise exception 'Invalid selfie path'; end if;
 select * into v_row from public.attendance where worker_id=v_worker.id and punch_out is null order by punch_in desc limit 1 for update;
 if not found then raise exception 'No open attendance session found'; end if;
 update public.attendance set punch_out=v_now,punch_out_photo=p_photo_path,total_minutes=greatest(0,floor(extract(epoch from (v_now-v_row.punch_in))/60)::integer),attendance_status='present'
 where id=v_row.id returning * into v_row;
 return v_row;
end; $$;

create or replace function public.admin_correct_attendance(p_attendance_id uuid,p_punch_in timestamptz,p_punch_out timestamptz,p_reason text)
returns void language plpgsql security definer set search_path=''
as $$
declare v_row public.attendance%rowtype;
begin
 if not public.is_admin() then raise exception 'Administrator access required'; end if;
 if coalesce(length(trim(p_reason)),0)<5 then raise exception 'Please provide a correction reason'; end if;
 if p_punch_in is null or (p_punch_out is not null and p_punch_out<p_punch_in) then raise exception 'Invalid punch times'; end if;
 select * into v_row from public.attendance where id=p_attendance_id for update;
 if not found then raise exception 'Attendance record not found'; end if;
 insert into public.attendance_corrections(attendance_id,old_punch_in,new_punch_in,old_punch_out,new_punch_out,reason,corrected_by)
 values(v_row.id,v_row.punch_in,p_punch_in,v_row.punch_out,p_punch_out,trim(p_reason),auth.uid());
 update public.attendance set punch_in=p_punch_in,punch_out=p_punch_out,total_minutes=case when p_punch_out is null then null else greatest(0,floor(extract(epoch from (p_punch_out-p_punch_in))/60)::integer) end,is_admin_corrected=true where id=v_row.id;
end; $$;

revoke all on function public.worker_punch_in(uuid,text) from public;
revoke all on function public.worker_punch_out(text) from public;
revoke all on function public.admin_correct_attendance(uuid,timestamptz,timestamptz,text) from public;
grant execute on function public.worker_punch_in(uuid,text) to authenticated;
grant execute on function public.worker_punch_out(text) to authenticated;
grant execute on function public.admin_correct_attendance(uuid,timestamptz,timestamptz,text) to authenticated;
