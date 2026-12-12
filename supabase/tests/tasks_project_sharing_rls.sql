-- Access-rule tests for 20261212120000_tasks_project_sharing.sql.
--
-- ONLY for a local or throwaway database with the migration applied. Run as the
-- postgres role. Everything uses synthetic users and rows inside one transaction
-- that is rolled back. Any failed check stops the script with "FAIL: …".
--   psql "$LOCAL_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/tasks_project_sharing_rls.sql

begin;

-- ── Helpers ──────────────────────────────────────────────────────────────────

create schema share_test;
grant usage on schema share_test to anon, authenticated;

create function share_test.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

-- Back to the superuser: auth.uid() is null again.
create function share_test.logout() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

create function share_test.ok(p_cond boolean, p_label text) returns void language plpgsql as $$
begin
  if p_cond is not true then raise exception 'FAIL: %', p_label; end if;
end $$;

-- A statement is denied when it raises, or when RLS leaves it with no rows.
create function share_test.denied(p_sql text, p_label text) returns void language plpgsql as $$
declare
  n bigint;
begin
  begin
    execute p_sql;
    get diagnostics n = row_count;
  exception when insufficient_privilege or invalid_parameter_value then
    return;
  end;
  if n <> 0 then raise exception 'FAIL: % (affected % rows)', p_label, n; end if;
end $$;

create function share_test.affects(p_sql text, p_rows bigint, p_label text) returns void language plpgsql as $$
declare
  n bigint;
begin
  execute p_sql;
  get diagnostics n = row_count;
  if n <> p_rows then raise exception 'FAIL: % (affected % rows, expected %)', p_label, n, p_rows; end if;
end $$;

grant execute on all functions in schema share_test to anon, authenticated;

-- ── Fixtures ─────────────────────────────────────────────────────────────────
-- users:    …01 owner  …02 viewer  …03 editor  …04 outsider  …05 unconfirmed
-- projects: …a1 shared  …a2 private
-- tasks:    …b1 shared  …b2 private project  …b3 no project

insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at)
select ('00000000-0000-4000-a000-0000000000' || n)::uuid,
       '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       name || '@example.test',
       case when name = 'unconfirmed' then null else now() end
from (values ('01','owner'), ('02','viewer'), ('03','editor'), ('04','outsider'), ('05','unconfirmed')) as u(n, name);

insert into public.tasks_projects (id, user_id, name) values
  ('00000000-0000-4000-a000-0000000000a1', '00000000-0000-4000-a000-000000000001', 'Shared'),
  ('00000000-0000-4000-a000-0000000000a2', '00000000-0000-4000-a000-000000000001', 'Private');

insert into public.tasks_items (id, user_id, project_id, title) values
  ('00000000-0000-4000-a000-0000000000b1', '00000000-0000-4000-a000-000000000001', '00000000-0000-4000-a000-0000000000a1', 'shared task'),
  ('00000000-0000-4000-a000-0000000000b2', '00000000-0000-4000-a000-000000000001', '00000000-0000-4000-a000-0000000000a2', 'private task'),
  ('00000000-0000-4000-a000-0000000000b3', '00000000-0000-4000-a000-000000000001', null, 'loose task');

insert into public.recurring_tasks (user_id, project_id, title) values
  ('00000000-0000-4000-a000-000000000001', '00000000-0000-4000-a000-0000000000a1', 'series');
insert into public.finance_categories (user_id, name, type) values
  ('00000000-0000-4000-a000-000000000001', 'secret', 'income');
insert into public.notes (user_id, title) values
  ('00000000-0000-4000-a000-000000000001', 'secret');

-- ── Owner: nothing changes for them ──────────────────────────────────────────

select share_test.login('00000000-0000-4000-a000-000000000001');
select share_test.ok((select count(*) from public.tasks_projects) = 2, 'owner sees own projects');
select share_test.ok((select count(*) from public.tasks_items) = 3, 'owner sees own tasks');
select share_test.affects($q$update public.tasks_items set project_id = '00000000-0000-4000-a000-0000000000a2' where id = '00000000-0000-4000-a000-0000000000b3'$q$, 1, 'owner moves a task between own projects');
select share_test.affects($q$update public.tasks_items set project_id = null where id = '00000000-0000-4000-a000-0000000000b3'$q$, 1, 'owner removes a task from a project');
select share_test.denied($q$select public.tasks_share_create_invite('00000000-0000-4000-a000-0000000000a1', 'owner@example.test', 'editor')$q$, 'owner cannot invite themself');
select share_test.denied($q$select public.tasks_share_create_invite('00000000-0000-4000-a000-0000000000a1', 'viewer@example.test', 'owner')$q$, 'owner role cannot be granted');

select set_config('share_test.viewer', public.tasks_share_create_invite('00000000-0000-4000-a000-0000000000a1', 'Viewer@example.test', 'viewer')->>'token', true);
select set_config('share_test.editor', public.tasks_share_create_invite('00000000-0000-4000-a000-0000000000a1', 'editor@example.test', 'editor')->>'token', true);
select set_config('share_test.unconfirmed', public.tasks_share_create_invite('00000000-0000-4000-a000-0000000000a1', 'unconfirmed@example.test', 'viewer')->>'token', true);
select share_test.denied($q$select token_hash from public.tasks_project_invites$q$, 'token hash is not readable');

-- ── Invitation links ─────────────────────────────────────────────────────────

select share_test.logout();
select share_test.login('00000000-0000-4000-a000-000000000004');
select share_test.ok(public.tasks_share_invite(current_setting('share_test.viewer'), true) = '{"status":"wrong_account"}'::jsonb, 'another account learns nothing and joins nothing');
select share_test.ok((public.tasks_share_invite('no-such-token', true))->>'status' = 'invalid', 'unknown token');

select share_test.logout();
select share_test.login('00000000-0000-4000-a000-000000000005');
select share_test.ok((public.tasks_share_invite(current_setting('share_test.unconfirmed'), true))->>'status' = 'email_unconfirmed', 'unconfirmed email cannot accept');

select share_test.logout();
select share_test.login('00000000-0000-4000-a000-000000000002');
select share_test.ok((public.tasks_share_invite(current_setting('share_test.viewer'), false))->>'status' = 'ok', 'viewer previews');
select share_test.ok((select count(*) from public.tasks_items) = 0, 'preview grants nothing');
select share_test.ok((public.tasks_share_invite(current_setting('share_test.viewer'), true))->>'status' = 'accepted', 'viewer accepts');
select share_test.ok((public.tasks_share_invite(current_setting('share_test.viewer'), true))->>'status' = 'already_member', 'second use does nothing new');

select share_test.logout();
select share_test.login('00000000-0000-4000-a000-000000000003');
select share_test.ok((public.tasks_share_invite(current_setting('share_test.editor'), true))->>'status' = 'accepted', 'editor accepts');

-- Revoked and expired links.
select share_test.logout();
select share_test.login('00000000-0000-4000-a000-000000000001');
select set_config('share_test.revoked', public.tasks_share_create_invite('00000000-0000-4000-a000-0000000000a1', 'outsider@example.test', 'editor')->>'token', true);
select public.tasks_share_revoke_invite(id) from public.tasks_project_invites
 where email = 'outsider@example.test' and revoked_at is null;
select set_config('share_test.expired', public.tasks_share_create_invite('00000000-0000-4000-a000-0000000000a1', 'outsider@example.test', 'editor')->>'token', true);
select share_test.logout();
update public.tasks_project_invites set expires_at = now() - interval '1 minute'
 where email = 'outsider@example.test' and revoked_at is null;
select share_test.login('00000000-0000-4000-a000-000000000004');
select share_test.ok((public.tasks_share_invite(current_setting('share_test.revoked'), true))->>'status' = 'revoked', 'revoked link');
select share_test.ok((public.tasks_share_invite(current_setting('share_test.expired'), true))->>'status' = 'expired', 'expired link');

-- ── Viewer: read only, this project only ─────────────────────────────────────

select share_test.logout();
select share_test.login('00000000-0000-4000-a000-000000000002');
select share_test.ok((select array_agg(name) from public.tasks_projects) = array['Shared'], 'viewer sees only the shared project');
select share_test.ok((select array_agg(title) from public.tasks_items) = array['shared task'], 'viewer sees only its tasks');
select share_test.ok((select count(*) from public.recurring_tasks) = 0, 'recurring series stay private');
select share_test.ok((select count(*) from public.finance_categories) = 0, 'finance stays private');
select share_test.ok((select count(*) from public.notes) = 0, 'notes stay private');
select share_test.ok((select count(*) from public.tasks_project_members) = 1, 'member sees only own membership');
select share_test.ok((select count(*) from public.tasks_project_invites) = 0, 'member sees no invites');
select share_test.denied($q$insert into public.tasks_items (user_id, project_id, title) values ('00000000-0000-4000-a000-000000000002', '00000000-0000-4000-a000-0000000000a1', 'x')$q$, 'viewer cannot create');
select share_test.denied($q$update public.tasks_items set title = 'x' where id = '00000000-0000-4000-a000-0000000000b1'$q$, 'viewer cannot edit');
select share_test.denied($q$delete from public.tasks_items where id = '00000000-0000-4000-a000-0000000000b1'$q$, 'viewer cannot delete');
select share_test.denied($q$select public.tasks_share_set_role('00000000-0000-4000-a000-0000000000a1', '00000000-0000-4000-a000-000000000002', 'editor')$q$, 'viewer cannot promote themself');
select share_test.denied($q$update public.tasks_project_members set role = 'editor'$q$, 'viewer cannot write memberships');

-- ── Editor: create and edit here, delete only own ────────────────────────────

select share_test.logout();
select share_test.login('00000000-0000-4000-a000-000000000003');
select share_test.affects($q$insert into public.tasks_items (id, user_id, project_id, title) values ('00000000-0000-4000-a000-0000000000c1', '00000000-0000-4000-a000-000000000003', '00000000-0000-4000-a000-0000000000a1', 'by editor') returning id$q$, 1, 'editor creates');
select share_test.ok((select user_id = '00000000-0000-4000-a000-000000000001' and created_by = '00000000-0000-4000-a000-000000000003' from public.tasks_items where id = '00000000-0000-4000-a000-0000000000c1'), 'owner owns it, editor is the author');
select share_test.affects($q$update public.tasks_items set title = 'edited' where id = '00000000-0000-4000-a000-0000000000b1'$q$, 1, 'editor edits the owner''s task');
select share_test.denied($q$delete from public.tasks_items where id = '00000000-0000-4000-a000-0000000000b1'$q$, 'editor cannot delete the owner''s task');
select share_test.denied($q$update public.tasks_items set created_by = auth.uid(), user_id = auth.uid() where id = '00000000-0000-4000-a000-0000000000b1'$q$, 'editor cannot take ownership');
select share_test.affects($q$update public.tasks_items set created_by = auth.uid() where id = '00000000-0000-4000-a000-0000000000b1'$q$, 1, 'authorship write is accepted but ignored');
select share_test.denied($q$delete from public.tasks_items where id = '00000000-0000-4000-a000-0000000000b1'$q$, 'and still cannot delete it');
select share_test.denied($q$update public.tasks_items set project_id = '00000000-0000-4000-a000-0000000000a2' where id = '00000000-0000-4000-a000-0000000000b1'$q$, 'editor cannot move a task to another project');
select share_test.denied($q$update public.tasks_items set project_id = null where id = '00000000-0000-4000-a000-0000000000c1'$q$, 'editor cannot take even own task out');
select share_test.denied($q$update public.tasks_items set title = 'x' where id = '00000000-0000-4000-a000-0000000000b2'$q$, 'private project is closed');
select share_test.denied($q$insert into public.tasks_items (user_id, project_id, title) values ('00000000-0000-4000-a000-000000000001', '00000000-0000-4000-a000-0000000000a2', 'x')$q$, 'cannot create in the private project');
select share_test.denied($q$insert into public.tasks_items (user_id, project_id, title) values ('00000000-0000-4000-a000-000000000001', null, 'x')$q$, 'cannot create outside projects');
select share_test.denied($q$insert into public.tasks_items (user_id, project_id, parent_task_id, title) values (auth.uid(), '00000000-0000-4000-a000-0000000000a1', '00000000-0000-4000-a000-0000000000b2', 'x')$q$, 'cannot hang a subtask on a private task');
select share_test.denied($q$update public.tasks_items set todos = '[{"id":"1","text":"x","taskId":"00000000-0000-4000-a000-0000000000b2"}]' where id = '00000000-0000-4000-a000-0000000000b1'$q$, 'cannot link a private task into a checklist');
select share_test.denied($q$insert into public.recurring_tasks (user_id, project_id, title) values (auth.uid(), '00000000-0000-4000-a000-0000000000a1', 'x')$q$, 'no recurring series in someone else''s project');
select share_test.denied($q$update public.tasks_projects set name = 'x'$q$, 'editor cannot rename the project');
select share_test.denied($q$delete from public.tasks_projects$q$, 'editor cannot delete the project');
select share_test.denied($q$select public.tasks_share_create_invite('00000000-0000-4000-a000-0000000000a1', 'x@example.test', 'viewer')$q$, 'editor cannot invite');
select share_test.denied($q$select public.tasks_share_revoke_member('00000000-0000-4000-a000-0000000000a1', '00000000-0000-4000-a000-000000000002')$q$, 'editor cannot revoke');
select share_test.denied($q$select public.tasks_share_set_role('00000000-0000-4000-a000-0000000000a1', '00000000-0000-4000-a000-000000000002', 'editor')$q$, 'editor cannot change roles');
select share_test.denied($q$delete from public.tasks_project_members$q$, 'editor cannot delete memberships');

-- A cascade must not delete the owner's subtask together with the editor's task.
select share_test.logout();
select share_test.login('00000000-0000-4000-a000-000000000001');
insert into public.tasks_items (id, user_id, project_id, parent_task_id, title) values
  ('00000000-0000-4000-a000-0000000000c2', auth.uid(), '00000000-0000-4000-a000-0000000000a1', '00000000-0000-4000-a000-0000000000c1', 'owner subtask');
select share_test.logout();
select share_test.login('00000000-0000-4000-a000-000000000003');
select share_test.denied($q$delete from public.tasks_items where id = '00000000-0000-4000-a000-0000000000c1'$q$, 'cascade cannot remove the owner''s subtask');
select share_test.affects($q$insert into public.tasks_items (id, user_id, project_id, title) values ('00000000-0000-4000-a000-0000000000c3', auth.uid(), '00000000-0000-4000-a000-0000000000a1', 'temp')$q$, 1, 'editor creates another');
select share_test.affects($q$delete from public.tasks_items where id = '00000000-0000-4000-a000-0000000000c3'$q$, 1, 'editor deletes own task');

-- ── Outsider and anonymous ───────────────────────────────────────────────────

select share_test.logout();
select share_test.login('00000000-0000-4000-a000-000000000004');
select share_test.ok((select count(*) from public.tasks_projects) = 0, 'outsider sees no projects');
select share_test.ok((select count(*) from public.tasks_items) = 0, 'outsider sees no tasks');
select share_test.ok((select count(*) from public.tasks_project_members) = 0, 'outsider sees no members');
select share_test.denied($q$insert into public.tasks_items (user_id, project_id, title) values (auth.uid(), '00000000-0000-4000-a000-0000000000a1', 'x')$q$, 'outsider cannot inject a task');
select share_test.denied($q$update public.tasks_items set title = 'x'$q$, 'outsider cannot edit');
select share_test.denied($q$select public.tasks_share_revoke_member('00000000-0000-4000-a000-0000000000a1', '00000000-0000-4000-a000-000000000002')$q$, 'outsider cannot revoke');

select share_test.logout();
set local role anon;
select share_test.denied($q$select * from public.tasks_project_members$q$, 'anon cannot read memberships');
select share_test.denied($q$select public.tasks_share_invite('x', false)$q$, 'anon cannot call the API');

-- ── Role change and revocation ───────────────────────────────────────────────

select share_test.logout();
select share_test.login('00000000-0000-4000-a000-000000000001');
select public.tasks_share_set_role('00000000-0000-4000-a000-0000000000a1', '00000000-0000-4000-a000-000000000003', 'viewer');
select share_test.logout();
select share_test.login('00000000-0000-4000-a000-000000000003');
select share_test.denied($q$update public.tasks_items set title = 'x'$q$, 'demoted editor cannot edit');

select share_test.logout();
select share_test.login('00000000-0000-4000-a000-000000000001');
select public.tasks_share_revoke_member('00000000-0000-4000-a000-0000000000a1', '00000000-0000-4000-a000-000000000003');
select share_test.logout();
select share_test.login('00000000-0000-4000-a000-000000000003');
select share_test.ok((select count(*) from public.tasks_projects) = 0, 'revoked: project is gone');
select share_test.ok((select count(*) from public.tasks_items) = 0, 'revoked: tasks are gone, own ones included');
select share_test.denied($q$delete from public.tasks_items$q$, 'revoked: cannot delete');
select share_test.ok((public.tasks_share_invite(current_setting('share_test.editor'), true))->>'status' = 'used', 'revoked: old link does not restore access');

-- ── Owner deletes the project: tasks stay theirs ─────────────────────────────

select share_test.logout();
select share_test.login('00000000-0000-4000-a000-000000000001');
select share_test.affects($q$delete from public.tasks_projects where id = '00000000-0000-4000-a000-0000000000a1'$q$, 1, 'owner deletes a shared project');
select share_test.ok((select count(*) from public.tasks_items where project_id is null) >= 3, 'its tasks remain with the owner');
select share_test.logout();
select share_test.login('00000000-0000-4000-a000-000000000002');
select share_test.ok((select count(*) from public.tasks_items) = 0, 'former viewer sees nothing');

select share_test.logout();
select 'ALL CHECKS PASSED' as result;

rollback;
