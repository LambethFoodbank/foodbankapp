import { beforeEach, expect, it, jest } from "@jest/globals";
import { ParcelsTableRow } from "@/app/parcels/parcelsTable/types";
import supabase from "@/supabaseClient";
import { packingDateOrSlotUpdate } from "./CommonDateAndSlot";

const mockSelect = jest.fn();
const mockIn = jest.fn(() => ({ select: mockSelect }));
const mockUpdate = jest.fn(() => ({ in: mockIn }));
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

const parcel = (parcelId: string): ParcelsTableRow => ({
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
                        last_updated: null,
                    },
                ],
                error: null,
            })
        );

        const result = await packingDateOrSlotUpdate("packingDate", "2027-01-01", [
            parcel("parcel-1"),
            parcel("parcel-2"),
        ]);

        expect(mockFrom).toHaveBeenCalledTimes(1);
        expect(mockUpdate).toHaveBeenCalledWith({ packing_date: "2027-01-01" });
        expect(mockIn).toHaveBeenCalledWith("primary_key", ["parcel-1", "parcel-2"]);
        expect(result).toEqual([
            { parcelId: "parcel-1", error: null },
            {
                parcelId: "parcel-2",
                error: { type: "concurrentUpdateConflict", logId: "warning-log-id" },
            },
        ]);
    });
});
