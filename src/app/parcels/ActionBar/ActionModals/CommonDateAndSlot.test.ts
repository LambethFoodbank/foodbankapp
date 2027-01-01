import { beforeEach, expect, it, jest } from "@jest/globals";
import { ParcelsTableRow } from "@/app/parcels/parcelsTable/types";
import supabase from "@/supabaseClient";
import { packingDateOrSlotUpdate } from "./CommonDateAndSlot";

const mockSelect = jest.fn();
const mockOr = jest.fn(() => ({ select: mockSelect }));
const mockUpdate = jest.fn(() => ({ or: mockOr }));
const mockFrom = supabase.from as unknown as jest.Mock;

jest.mock("@/supabaseClient", () => ({
    __esModule: true,
    default: { from: jest.fn() },
}));

jest.mock("@/logger/logger", () => ({
    logErrorReturnLogId: jest.fn(() => Promise.resolve("error-log-id")),
    logWarningReturnLogId: jest.fn(() => Promise.resolve("warning-log-id")),
}));

jest.mock("@/server/auditLog", () => ({
    sendAuditLog: jest.fn(() => Promise.resolve()),
}));

const parcel = (parcelId: string, lastUpdated = "2026-12-31T10:00:00+00:00"): ParcelsTableRow => ({
    parcelId,
    clientId: "client-id",
    fullName: "Client",
    familyCategory: "Family",
    addressPostcode: { postcode: "SW1A 1AA", isDeliverable: true },
    phoneNumber: "01234567890",
    deliveryCollection: {
        collectionCentreName: "Centre",
        collectionCentreAcronym: "C",
        congestionChargeApplies: false,
        listType: null,
    },
    packingSlot: "slot-id",
    collectionDatetime: null,
    lastStatus: null,
    voucherNumber: null,
    listType: null,
    referralAgency: null,
    referrerName: null,
    referrerEmail: null,
    referrerPhone: null,
    iconsColumn: { flaggedForAttention: false, requiresFollowUpPhoneCall: false },
    packingDate: null,
    lastUpdated,
    createdAt: null,
    clientIsActive: true,
    email: null,
});

describe("packingDateOrSlotUpdate", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockFrom.mockReturnValue({ update: mockUpdate });
    });

    it("updates selected parcels in one request and reports rows not returned", async () => {
        const firstLastUpdated = "2026-12-31T10:00:00+00:00";
        const secondLastUpdated = "2026-12-30T09:00:00+00:00";
        mockSelect.mockImplementation(() =>
            Promise.resolve({
                data: [
                    {
                        primary_key: "parcel-1",
                        client_id: "client-id",
                        packing_date: "2027-01-01",
                        packing_slot: "slot-id",
                        voucher_number: null,
                        collection_centre: null,
                        collection_datetime: null,
                        last_updated: "2027-01-01T10:00:00+00:00",
                    },
                ],
                error: null,
            })
        );

        const result = await packingDateOrSlotUpdate("packingDate", "2027-01-01", [
            parcel("parcel-1", firstLastUpdated),
            parcel("parcel-2", secondLastUpdated),
        ]);

        expect(mockFrom).toHaveBeenCalledTimes(1);
        expect(mockUpdate).toHaveBeenCalledWith({ packing_date: "2027-01-01" });
        expect(mockOr).toHaveBeenCalledWith(
            `and(primary_key.eq.parcel-1,last_updated.eq.${JSON.stringify(firstLastUpdated)}),` +
                `and(primary_key.eq.parcel-2,last_updated.eq.${JSON.stringify(secondLastUpdated)})`
        );
        expect(result).toEqual([
            { parcelId: "parcel-1", error: null },
            {
                parcelId: "parcel-2",
                error: { type: "concurrentUpdateConflict", logId: "warning-log-id" },
            },
        ]);
    });
});
