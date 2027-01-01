drop view if exists "public"."reports";


create or replace view public.parcels_plus
with (security_invoker = true) as
select
    parcels.primary_key as parcel_id,
    parcels.collection_datetime,
    parcels.packing_date,
    parcels.created_at,
    packing_slots.name as packing_slot_name,
    packing_slots."order" as packing_slot_order,
    parcels.voucher_number,
    collection_centres.name as collection_centre_name,
    collection_centres.acronym as collection_centre_acronym,
    collection_centres.is_delivery,
    clients.primary_key as client_id,
    clients.full_name as client_full_name,
    clients.address_postcode as client_address_postcode,
    clients.phone_number as client_phone_number,
    clients.is_active as client_is_active,
    family_count.family_count,
    parcels_latest_events.event_name as last_status_event_name,
    parcels_latest_events.event_data as last_status_event_data,
    parcels_latest_events.event_timestamp as last_status_timestamp,
    parcels_latest_events.workflow_order as last_status_workflow_order,
    parcels_latest_events.is_successfully_completed as last_status_is_successfully_completed,
    clients.delivery_instructions as client_delivery_instructions,
    parcels.list_type,
    parcels.referral_agency,
    parcels.referrer_name,
    parcels.referrer_email,
    parcels.referrer_phone,
    clients.email as client_email,
    parcels.flagged_for_attention,
    parcels.signposting_call_required,
    array_to_string(clients.additional_phone_numbers, ', ') as client_additional_phone_numbers_text,
    clients_plus.is_deliverable,
    clients_plus.sorted_address_postcode as sorted_client_address_postcode,
    parcels.last_updated
from public.parcels
    left join public.collection_centres on parcels.collection_centre = collection_centres.primary_key
    left join public.clients on parcels.client_id = clients.primary_key
    left join public.clients_plus on clients_plus.client_id = clients.primary_key
    left join public.packing_slots on parcels.packing_slot = packing_slots.primary_key
    left join public.family_count on family_count.family_id = clients.family_id
    left join public.parcels_latest_events on parcels_latest_events.parcel_id = parcels.primary_key
order by parcels.packing_date desc;


create or replace view "public"."reports" with (security_invoker = true) as
    with
        completed_parcels as (
            select
                parcels_plus.parcel_id,
                parcels_plus.packing_date,
                parcels_plus.family_count,
                clients.pet_food
            from
                parcels_plus
                left join clients on parcels_plus.client_id = clients.primary_key
            where
                parcels_plus.last_status_is_successfully_completed
        ),
        first_completed_parcel as (
            select min(packing_date) as start_date
            from completed_parcels
        ),
        list_of_weeks as (
            select generate_series(
                (0)::numeric,
                ceil(
                    (
                        extract(epoch from date_trunc('week'::text, (current_date)::timestamp with time zone))
                        -
                        extract(epoch from first_completed_parcel.start_date)
                    )
                    /
                    ((((60 * 60) * 24) * 7))::numeric
                )
            ) as number_of_weeks_ago
            from first_completed_parcel
        )
    select
        to_char(
            date_trunc('week'::text, (current_date)::timestamp with time zone) - ((list_of_weeks.number_of_weeks_ago)::double precision * '7 days'::interval),
            'YYYY-MM-DD'::text
        ) as week_commencing,
        count(
            case
                when (completed_parcels.family_count = 1) then 1
                else null::integer
            end) as family_size_1,
        count(
            case
                when (completed_parcels.family_count = 2) then 1
                else null::integer
            end) as family_size_2,
        count(
            case
                when (completed_parcels.family_count = 3) then 1
                else null::integer
            end) as family_size_3,
        count(
            case
                when (completed_parcels.family_count = 4) then 1
                else null::integer
            end) as family_size_4,
        count(
            case
                when (completed_parcels.family_count = 5) then 1
                else null::integer
            end) as family_size_5,
        count(
            case
                when (completed_parcels.family_count = 6) then 1
                else null::integer
            end) as family_size_6,
        count(
            case
                when (completed_parcels.family_count = 7) then 1
                else null::integer
            end) as family_size_7,
        count(
            case
                when (completed_parcels.family_count = 8) then 1
                else null::integer
            end) as family_size_8,
        count(
            case
                when (completed_parcels.family_count = 9) then 1
                else null::integer
            end) as family_size_9,
        count(
            case
                when (completed_parcels.family_count >= 10) then 1
                else null::integer
            end) as family_size_10_plus,
        count(completed_parcels.parcel_id) as total_parcels,
        count(
            case
                when (completed_parcels.pet_food = array['Cat'::text]) then 1
                else null::integer
            end) as cat,
        count(
            case
                when (completed_parcels.pet_food = array['Dog'::text]) then 1
                else null::integer
            end) as dog,
        count(
            case
                when (completed_parcels.pet_food @> array['Cat'::text, 'Dog'::text]) then 1
                else null::integer
            end) as cat_and_dog,
        count(
            case
                when (not (completed_parcels.pet_food = array[]::text[])) then 1
                else null::integer
            end) as total_with_pets
    from (
        list_of_weeks
        left join completed_parcels on ((
                (date_trunc('week'::text, (current_date)::timestamp with time zone) - ((list_of_weeks.number_of_weeks_ago)::double precision * '7 days'::interval))
                    <=
                    completed_parcels.packing_date
            )
            and (
                completed_parcels.packing_date
                    <
                    ((date_trunc('week'::text, (current_date)::timestamp with time zone) - ((list_of_weeks.number_of_weeks_ago)::double precision * '7 days'::interval)) + '7 days'::interval)
            )
        )
    )
    group by (
        to_char(
            date_trunc('week'::text, (current_date)::timestamp with time zone) - ((list_of_weeks.number_of_weeks_ago)::double precision * '7 days'::interval),
            'YYYY-MM-DD'::text
        )
    )
    order by (
        to_char(
            date_trunc('week'::text, (current_date)::timestamp with time zone) - ((list_of_weeks.number_of_weeks_ago)::double precision * '7 days'::interval),
            'YYYY-MM-DD'::text
        )
    ) desc;
