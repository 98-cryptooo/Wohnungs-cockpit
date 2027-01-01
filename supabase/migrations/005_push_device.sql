-- Nachbesserung der Benachrichtigungen nach dem Code-Review. Einmalig ausfuehren, NACH 004.
--  1. Geraete-Kennung: hh_push_from nimmt optional p_dev an (Zufalls-ID des Geraets). Das Abo merkt sich
--     dieselbe Kennung, so bekommt ein Geraet nie die eigenen Eintraege gemeldet (auch das gemeinsame iPad).
--  2. Ein Eintrag, der nur als Loeschmarke existierte (z. B. Essensplan-Platz geleert und neu belegt), zaehlt als neu.

alter table hh_push_subs add column if not exists device text;
alter table hh_notify add column if not exists device text;

drop function if exists hh_push_from(text, text, jsonb, text);

create or replace function hh_push_from(p_code text, p_list text, p_items jsonb, p_from text, p_dev text default null)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  it jsonb;
  v_n integer := 0;
  v_id text;
  v_ts bigint;
  v_max_ts bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint + 300000;
  v_max_bytes integer;
  v_minute bigint := floor(extract(epoch from clock_timestamp()) / 60)::bigint;
  v_rate integer;
  v_ins boolean;
  v_data jsonb;
  v_del boolean;
  v_new jsonb := '[]'::jsonb;
  v_sender text;
  v_nid bigint;
  v_old boolean;
  v_found boolean;
  v_dev text;
begin
  if not exists (select 1 from hh_households h where h.code = p_code) then
    raise exception 'unknown household';
  end if;
  if p_list not in ('shop', 'recipes', 'tasks', 'cats', 'inbox-rik', 'inbox-melina') then
    raise exception 'unknown list';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'items must be an array';
  end if;
  if jsonb_array_length(p_items) > 200 then
    raise exception 'too many items';
  end if;
  -- Partner-App schickt keinen Absender: sie gehoert Melina
  v_dev := case when p_dev ~ '^[A-Za-z0-9_-]{8,64}$' then p_dev else null end;
  v_sender := case when p_from in ('rik', 'melina', 'shared') then p_from else 'melina' end;

  insert into hh_rate as r (household, minute, n) values (p_code, v_minute, 1)
    on conflict (household, minute) do update set n = r.n + 1
    returning r.n into v_rate;
  if v_rate > 60 then
    raise exception 'rate limit';
  end if;
  delete from hh_rate where household = p_code and minute < v_minute - 5;

  v_max_bytes := case when p_list = 'recipes' then 100000 else 20000 end;

  for it in select * from jsonb_array_elements(p_items) loop
    v_id := it->>'id';
    if v_id is null or length(v_id) = 0 or length(v_id) > 64 then
      raise exception 'bad id';
    end if;
    begin
      v_ts := (it->>'ts')::bigint;
    exception when others then
      raise exception 'bad ts';
    end;
    if v_ts is null or v_ts < 0 then
      raise exception 'bad ts';
    end if;
    v_ts := least(v_ts, v_max_ts);
    if octet_length(coalesce((it->'data')::text, '')) > v_max_bytes then
      raise exception 'item too large';
    end if;
    v_data := it->'data';
    v_del := coalesce((it->>'deleted')::boolean, false);

    -- Vorher unbekannt oder geloescht (Loeschmarke) zaehlt als neu
    select s.deleted into v_old from hh_items s where s.household = p_code and s.list = p_list and s.id = v_id;
    v_found := found;
    v_ins := null;
    insert into hh_items as s (household, list, id, data, ts, deleted, server_at)
    values (p_code, p_list, v_id, v_data, v_ts, v_del, clock_timestamp())
    on conflict (household, list, id) do update
      set data = excluded.data, ts = excluded.ts, deleted = excluded.deleted, server_at = clock_timestamp()
      where s.ts < excluded.ts
    returning true into v_ins;
    v_ins := coalesce(v_ins, false) and (not v_found or coalesce(v_old, false));
    v_n := v_n + 1;

    -- Nur wirklich neue, sichtbare Eintraege melden (kein Abhaken, kein Bearbeiten, kein Loeschen)
    if v_ins is true and not v_del and jsonb_typeof(v_data) = 'object' and jsonb_array_length(v_new) < 50 then
      if p_list = 'shop' and not coalesce((v_data->>'done')::boolean, false) and coalesce(v_data->>'t', '') <> '' then
        v_new := v_new || jsonb_build_array(jsonb_build_object('l', 'shop', 't', left(v_data->>'t', 80), 'q', left(coalesce(v_data->>'q', ''), 20)));
      elsif p_list = 'tasks' and not coalesce((v_data->>'note')::boolean, false) and not coalesce((v_data->>'done')::boolean, false) and coalesce(v_data->>'text', '') <> '' then
        v_new := v_new || jsonb_build_array(jsonb_build_object('l', 'tasks', 't', left(v_data->>'text', 80), 'who', left(coalesce(v_data->>'who', ''), 10)));
      elsif p_list = 'recipes' and coalesce(v_data->>'name', '') <> '' then
        v_new := v_new || jsonb_build_array(jsonb_build_object('l', 'recipes', 't', left(v_data->>'name', 80)));
      elsif p_list = 'cats' and v_id like 'meal-%' and coalesce(v_data->>'rid', '') <> '' then
        v_new := v_new || jsonb_build_array(jsonb_build_object('l', 'meal', 'id', v_id, 'rid', left(v_data->>'rid', 64)));
      end if;
    end if;
  end loop;

  delete from hh_items
    where household = p_code and list = p_list and deleted and server_at < now() - interval '60 days';
  if (select count(*) from hh_items where household = p_code and list = p_list and not deleted) > 2000 then
    raise exception 'list too large';
  end if;

  -- Benachrichtigen, wenn jemand anderes ein Abo hat. Fehler hier duerfen den Abgleich nie stoppen.
  if jsonb_array_length(v_new) > 0 and exists (
    select 1 from hh_push_subs s where s.household = p_code and (s.who <> v_sender or v_sender = 'shared')
      and (v_dev is null or s.device is distinct from v_dev)
  ) then
    begin
      delete from hh_notify where created_at < now() - interval '1 day';
      insert into hh_notify (household, sender, device, items) values (p_code, v_sender, v_dev, v_new) returning id into v_nid;
      perform net.http_post(
        url := 'https://gzyhpjcyuyepkpapcnyu.supabase.co/functions/v1/notify',
        body := jsonb_build_object('action', 'fanout', 'id', v_nid),
        headers := '{"Content-Type": "application/json"}'::jsonb,
        timeout_milliseconds := 10000
      );
    exception when others then
      null;
    end;
  end if;
  return v_n;
end $$;

create or replace function hh_push(p_code text, p_list text, p_items jsonb)
returns integer
language sql security definer set search_path = public as $$
  select hh_push_from(p_code, p_list, p_items, null, null)
$$;

revoke all on function hh_push_from(text, text, jsonb, text, text) from public;
revoke all on function hh_push(text, text, jsonb) from public;
grant execute on function hh_push_from(text, text, jsonb, text, text) to anon;
grant execute on function hh_push(text, text, jsonb) to anon;
