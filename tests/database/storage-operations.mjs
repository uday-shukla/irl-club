// Isolated test transport only. This local GUC is not a claim about the hosted
// Storage service's internals; production uses its existing operation helpers.
export const storageFixtureSQL=`
create function storage.operation() returns text language sql stable as $$
 select coalesce(current_setting('local.irl_fixture_operation',true),'');
$$;
create function storage.allow_any_operation(operations text[]) returns boolean language sql stable as $$
 select coalesce(nullif(regexp_replace(storage.operation(),'^storage[.]',''),'') = any(
  array(select regexp_replace(x,'^storage[.]','') from unnest(operations) x where nullif(x,'') is not null)
 ),false);
$$;
grant execute on function storage.operation(),storage.allow_any_operation(text[]) to anon,authenticated;
`;
