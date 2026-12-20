create table "public"."parcels_latest_events" (
    "parcel_id" uuid not null,
    "event_id" uuid not null,
    "event_name" text not null,
    "event_timestamp" timestamp with time zone not null,
    "event_data" text,
    "workflow_order" bigint not null,
    "is_successfully_completed" boolean not null
);

alter table "public"."parcels_latest_events"
    add constraint "parcels_latest_events_pkey"
    primary key ("parcel_id");

alter table "public"."parcels_latest_events"
    add constraint "parcels_latest_events_parcel_id_fkey"
    foreign key ("parcel_id")
    references "public"."parcels"("primary_key")
    on delete cascade;

insert into "public"."parcels_latest_events" (
    "parcel_id",
    "event_id",
    "event_name",
    "event_timestamp",
    "event_data",
    "workflow_order",
    "is_successfully_completed"
)
select distinct on (events.parcel_id)
    events.parcel_id,
    events.primary_key,
    events.new_parcel_status,
    events."timestamp",
    events.event_data,
    status_order.workflow_order,
    status_order.is_successfully_completed_event
from "public"."events"
left join "public"."status_order"
    on status_order.event_name = events.new_parcel_status
order by
    events.parcel_id,
    events."timestamp" desc,
    events.primary_key desc;

create or replace function "public"."update_parcels_latest_event"()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    latest_workflow_order bigint;
    latest_is_successfully_completed boolean;
begin
    select
        workflow_order,
        is_successfully_completed_event
    into
        latest_workflow_order,
        latest_is_successfully_completed
    from "public"."status_order"
    where event_name = new.new_parcel_status;

    insert into "public"."parcels_latest_events" (
        "parcel_id",
        "event_id",
        "event_name",
        "event_timestamp",
        "event_data",
        "workflow_order",
        "is_successfully_completed"
    )
    values (
        new.parcel_id,
        new.primary_key,
        new.new_parcel_status,
        new."timestamp",
        new.event_data,
        latest_workflow_order,
        latest_is_successfully_completed
    )
    on conflict ("parcel_id") do update
    set
        "event_id" = excluded."event_id",
        "event_name" = excluded."event_name",
        "event_timestamp" = excluded."event_timestamp",
        "event_data" = excluded."event_data",
        "workflow_order" = excluded."workflow_order",
        "is_successfully_completed" = excluded."is_successfully_completed"
    where
        excluded."event_timestamp" > "parcels_latest_events"."event_timestamp"
        or (
            excluded."event_timestamp" = "parcels_latest_events"."event_timestamp"
            and excluded."event_id" > "parcels_latest_events"."event_id"
        );

    return new;
end;
$$;

create trigger "update_parcels_latest_event"
after insert on "public"."events"
for each row
execute function "public"."update_parcels_latest_event"();

revoke execute on function "public"."update_parcels_latest_event"()
from public, anon, authenticated, service_role;

alter table "public"."parcels_latest_events" enable row level security;

create policy "Logged in roles"
on "public"."parcels_latest_events"
for select
to "authenticated"
using (true);

grant select on table "public"."parcels_latest_events" to "authenticated";
grant select on table "public"."parcels_latest_events" to "service_role";
