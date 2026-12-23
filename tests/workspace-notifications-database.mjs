import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const { PGlite } = await import(process.argv[2] || '@electric-sql/pglite');
const db = new PGlite();
await db.exec(`create role authenticated;create role anon;create schema auth;create schema storage;
create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('app.uid',true),'')::uuid$$;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text,metadata jsonb);alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$select (string_to_array(name,'/'))[1:array_length(string_to_array(name,'/'),1)-1]$$;
grant usage on schema public,auth,storage to authenticated;grant select,insert on storage.objects to authenticated;`);
for (const f of [
  '003_konsadem_workspace.sql',
  '004_workspace_management.sql',
  '005_staff_access.sql',
  '006_workspace_notifications.sql',
  '007_workspace_collaboration.sql',
  '007_workspace_collaboration.sql',
])
  await db.exec(await readFile(new URL('../supabase/' + f, import.meta.url), 'utf8'));
const ids = [
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333',
];
for (const id of ids) await db.query('insert into auth.users values($1)', [id]);
for (const [i, role] of [
  [0, 'admin'],
  [1, 'reviewer'],
  [2, 'member'],
])
  await db.query('insert into dms_members(user_id,display_name,role) values($1,$2,$3)', [
    ids[i],
    `Person ${i}`,
    role,
  ]);
const as = async (i) => {
  await db.exec('reset role');
  await db.query("select set_config('app.uid',$1,false)", [ids[i]]);
  await db.exec('set role authenticated');
};
const path = ids[0] + '/file/plan.pdf';
await db.query(
  'insert into storage.objects(bucket_id,name,metadata) values(\'konsadem-documents\',$1,\'{"size":100,"mimetype":"application/pdf"}\')',
  [path],
);
await as(0);
const {
  rows: [doc],
} = await db.query(
  "insert into dms_documents(root_id,title,project,file_path,file_name,mime_type,size_bytes,uploaded_by,reviewer_id) values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Drawing','Project',$1,'plan.pdf','application/pdf',100,$2,$3) returning id",
  [path, ids[0], ids[1]],
);
await db.query("select dms_set_review_deadline($1,'2027-02-10')", [doc.id]);
assert.equal((await db.query('select count(*)::int n from dms_review_deadlines')).rows[0].n, 1);
await as(2);
await assert.rejects(() => db.query("select dms_set_review_deadline($1,'2027-02-11')", [doc.id]));
assert.equal((await db.query('select count(*)::int n from dms_notifications')).rows[0].n, 0);
await as(0);
await db.query("update dms_documents set status='in_review' where id=$1", [doc.id]);
await assert.rejects(() => db.query("select dms_set_review_deadline($1,'2027-02-11')", [doc.id]));
assert.equal((await db.query('select count(*)::int n from dms_notifications')).rows[0].n, 0);
await as(1);
let n = (await db.query('select * from dms_notifications')).rows;
assert.equal(n.length, 1);
await db.query('select dms_mark_notification_read($1)', [n[0].id]);
assert.ok((await db.query('select read_at from dms_notifications')).rows[0].read_at);
await db.query(
  "update dms_documents set status='revision_requested',review_note='Please revise' where id=$1",
  [doc.id],
);
await as(0);
n = (await db.query('select * from dms_notifications')).rows;
assert.equal(n.length, 1);
assert.match(n[0].message, /revision/);
await assert.rejects(() =>
  db.query("insert into dms_notifications(recipient_id,document_id,message) values($1,$2,'forged')", [
    ids[0],
    doc.id,
  ]),
);
const organize = (op) => db.query('select dms_organize($1,array[$2::uuid])', [op, doc.id]);
await organize('star');
assert.equal((await db.query('select * from dms_stars')).rows.length, 1);
await as(2);
assert.equal((await db.query('select * from dms_stars')).rows.length, 0);
await assert.rejects(organize('bin'), /Author or administrator/);
await db.query("select dms_organize('comment',array[$1::uuid],'Check grid',2,25,36)", [doc.id]);
await assert.rejects(
  db.query("select dms_organize('comment',array[$1::uuid],'Off page',2,-2,45)", [doc.id]),
);
await as(0);
const [pin] = (await db.query('select * from dms_comments')).rows;
assert.equal(pin.author_id, ids[2]);
assert.equal(pin.page, 2);
await organize('bin');
await assert.rejects(
  db.query("update dms_documents set status='in_review' where id=$1", [doc.id]),
  /Restore/,
);
await organize('restore');
await db.query("update dms_documents set status='in_review' where id=$1", [doc.id]);
await assert.rejects(organize('bin'), /Finish/);
console.log('PASS: private stars, comment pins, bin permissions and restore, active review protection');
await db.close();
console.log('PASS: deadline permissions, private notifications, read receipts and review alerts');
