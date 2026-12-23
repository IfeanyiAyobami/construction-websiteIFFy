-- After 003–006. Stars follow revisions. Recycling hides a whole document,
-- keeps the private object and history, and never purges a file.
begin;
create table if not exists public.dms_stars (
 user_id uuid references public.dms_members(user_id) not null,
 root_id uuid not null, primary key(user_id,root_id)
);
create table if not exists public.dms_bin (
 root_id uuid primary key, removed_by uuid not null references public.dms_members(user_id),
 removed_at timestamptz not null default now()
);
create table if not exists public.dms_comments (
 id bigint generated always as identity primary key,
 document_id uuid not null references public.dms_documents(id),
 author_id uuid not null references public.dms_members(user_id),
 body text not null check(length(trim(body)) between 1 and 4000),
 page integer, x double precision, y double precision,
 created_at timestamptz not null default now(),
 check ((page is null and x is null and y is null) or
        (page is not null and x is not null and y is not null and page>0 and x between 0 and 100 and y between 0 and 100))
);
create index if not exists dms_comment_thread on public.dms_comments(document_id,id);
alter table public.dms_stars enable row level security;
alter table public.dms_bin enable row level security;
alter table public.dms_comments enable row level security;
revoke all on public.dms_stars,public.dms_bin,public.dms_comments from public,anon,authenticated;
grant select on public.dms_stars,public.dms_bin,public.dms_comments to authenticated;
drop policy if exists own_stars on public.dms_stars;
create policy own_stars on public.dms_stars for select to authenticated
 using(user_id=(select auth.uid()) and (select public.dms_role()) is not null);
drop policy if exists staff_bin on public.dms_bin;
create policy staff_bin on public.dms_bin for select to authenticated using((select public.dms_role()) is not null);
drop policy if exists staff_comments on public.dms_comments;
create policy staff_comments on public.dms_comments for select to authenticated using((select public.dms_role()) is not null);

create or replace function public.dms_organize(op text, doc_ids uuid[], note text default null,
 sheet integer default null, pos_x double precision default null, pos_y double precision default null)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); access_role text:=public.dms_role(); item uuid; d public.dms_documents;
begin
 if actor is null or access_role is null then raise exception 'Workspace membership required'; end if;
 if op is null or op not in ('star','unstar','bin','restore','comment')
 or coalesce(cardinality(doc_ids),0) not between 1 and 1000
 or (op='comment' and cardinality(doc_ids)<>1) then raise exception 'Invalid request'; end if;
 for item in select distinct unnest(doc_ids) order by 1 loop
  select * into strict d from public.dms_documents where id=item;
  perform pg_advisory_xact_lock(hashtextextended(d.root_id::text,0));
  if not exists(select 1 from public.dms_documents where id=item and revision=(select max(revision) from public.dms_documents where root_id=d.root_id))
  then raise exception 'A newer revision exists. Refresh first.'; end if;
  if op<>'restore' and exists(select 1 from public.dms_bin where root_id=d.root_id) then raise exception 'Restore this document first';end if;
  if op='star' then insert into public.dms_stars values(actor,d.root_id) on conflict do nothing;
  elsif op='unstar' then delete from public.dms_stars where user_id=actor and root_id=d.root_id;
  else
   if op='comment' then
    insert into public.dms_comments(document_id,author_id,body,page,x,y) values(item,actor,trim(note),sheet,pos_x,pos_y);
   else
    if access_role<>'admin' and actor<>d.uploaded_by then raise exception 'Author or administrator required'; end if;
    if op='bin' then
     if d.status='in_review' then raise exception 'Finish the review before recycling this document';end if;
     insert into public.dms_bin(root_id,removed_by) values(d.root_id,actor);
    else
     delete from public.dms_bin where root_id=d.root_id;
     if not found then raise exception 'Already restored';end if;
    end if;
   end if;
   insert into public.dms_activity(document_id,actor_id,action) values(item,actor,
      case op when 'bin' then 'Moved to recycle bin' when 'restore' then 'Restored document' else 'Posted comment' end);
  end if;
 end loop;
end $$;
revoke all on function public.dms_organize(text,uuid[],text,integer,double precision,double precision) from public,anon;
grant execute on function public.dms_organize(text,uuid[],text,integer,double precision,double precision) to authenticated;

create or replace function public.dms_check_bin() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(new.root_id::text,0));
 if exists(select 1 from public.dms_bin where root_id=new.root_id) then raise exception 'Restore the document first'; end if;
 if tg_op='UPDATE' and exists(select 1 from public.dms_documents where root_id=old.root_id and revision>old.revision) then raise exception 'Only the latest revision is editable'; end if;
 return new;
end $$;
drop trigger if exists dms_check_bin on public.dms_documents;
create trigger dms_check_bin before insert or update on public.dms_documents for each row execute function public.dms_check_bin();
commit;
