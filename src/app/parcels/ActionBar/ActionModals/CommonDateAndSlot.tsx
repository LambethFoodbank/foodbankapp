import { UpdateParcelError } from "../../form/submitFormHelpers";
import { ParcelsTableRow } from "../../parcelsTable/types";
import { AuditLog, sendAuditLog } from "@/server/auditLog";
import { logErrorReturnLogId, logWarningReturnLogId } from "@/logger/logger";
import supabase from "@/supabaseClient";

export const getUpdateErrorMessage = ({
    parcelId,
    error,
}: {
    parcelId: string | null;
    error: UpdateParcelError | null;
}): string | undefined => {
    let errorMessage = "";
    switch (error?.type) {
        case "failedToUpdateParcel":
            errorMessage = "Failed to update parcel data.";
            break;
        case "concurrentUpdateConflict":
            errorMessage = "Record has been edited recently - please refresh the page.";
            break;
    }
    if (errorMessage === "") {
        return;
    }
    return `${errorMessage} Parcel Id: ${parcelId} Log Id: ${error?.logId}`;
};

type UpdateField = "packingDate" | "packingSlot";

export const packingDateOrSlotUpdate = async (
    updateField: UpdateField,
    packingDateOrSlotData: string,
    parcels: ParcelsTableRow[]
): Promise<{ parcelId: string | null; error: UpdateParcelError | null }[]> => {
    type FieldToUpdate = {
        packing_date?: string;
        packing_slot?: string;
    };

    let fieldToUpdate: FieldToUpdate;
    let action: string;

    switch (updateField) {
        case "packingDate":
            fieldToUpdate = {
                packing_date: packingDateOrSlotData,
            };
            action = "change packing date";
            break;
        case "packingSlot":
            fieldToUpdate = {
                packing_slot: packingDateOrSlotData,
            };
            action = "change packing slot";
            break;
    }

    if (parcels.length === 0) {
        return [];
    }

    const lastUpdatedFilters = parcels
        .map(
            (parcel) =>
                `and(primary_key.eq.${parcel.parcelId},last_updated.eq.${JSON.stringify(parcel.lastUpdated)})`
        )
        .join(",");

    const { data: updatedParcels, error: updateError } = await supabase
        .from("parcels")
        .update(fieldToUpdate)
        .or(lastUpdatedFilters)
        .select(
            "primary_key, client_id, packing_date, packing_slot, voucher_number, collection_centre, collection_datetime, last_updated"
        );

    if (updateError) {
        const logId = await logErrorReturnLogId("Error with update: parcel data", updateError);
        await Promise.all(
            parcels.map((parcel) =>
                sendAuditLog({
                    action,
                    content: {
                        parcelDetails: { parcelId: parcel.parcelId, ...fieldToUpdate },
                    },
                    clientId: parcel.clientId,
                    parcelId: parcel.parcelId,
                    wasSuccess: false,
                    logId,
                })
            )
        );
        return parcels.map((parcel) => ({
            parcelId: parcel.parcelId,
            error: { type: "failedToUpdateParcel", logId },
        }));
    }

    const updatedParcelsById = new Map(
        updatedParcels.map((parcel) => [parcel.primary_key, parcel])
    );

    return Promise.all(
        parcels.map(async (parcel) => {
            const updatedParcel = updatedParcelsById.get(parcel.parcelId);
            if (!updatedParcel) {
                const logId = await logWarningReturnLogId("Concurrent editing of parcel");
                await sendAuditLog({
                    action,
                    content: {
                        parcelDetails: { parcelId: parcel.parcelId, ...fieldToUpdate },
                        count: 0,
                    },
                    clientId: parcel.clientId,
                    parcelId: parcel.parcelId,
                    wasSuccess: false,
                    logId,
                });
                return {
                    parcelId: parcel.parcelId,
                    error: { type: "concurrentUpdateConflict", logId },
                };
            }

            const parcelRecord = {
                client_id: updatedParcel.client_id,
                packing_date: updatedParcel.packing_date,
                packing_slot: updatedParcel.packing_slot,
                voucher_number: updatedParcel.voucher_number,
                collection_centre: updatedParcel.collection_centre,
                collection_datetime: updatedParcel.collection_datetime,
                last_updated: updatedParcel.last_updated,
            };
            const auditLog = {
                action,
                content: { parcelDetails: parcelRecord, count: 1 },
                clientId: parcel.clientId,
                parcelId: parcel.parcelId,
            } as const satisfies Partial<AuditLog>;

            void sendAuditLog({ ...auditLog, wasSuccess: true });
            return { parcelId: parcel.parcelId, error: null };
        })
    );
};
