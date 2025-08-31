const { statusCodes } = require("au-helpers");
const { validateCardPurchaseEnabled } = require("../../utilities/cardPurchase");
const { getPartnerById } = require("../../models/DDB");

jest.mock("../../models/DDB", () => {
  return {
    ...jest.requireActual("../../models/DDB"),
    getPartnerById: jest.fn()
  };
});
describe("Utilities :: Card Purchase", () => {
  afterEach(() => {
    jest.clearAllMocks();
  });
  it("should return true if partner is configured to purchase card, create and upgrade", async () => {
    getPartnerById.mockReturnValue(
      Promise.resolve({
        configuration: {
          features: { purchaseCard: true },
          services: { purchaseCardCreate: true, purchaseCardUpgrade: true }
        }
      })
    );
    let result;
    try {
      result = await validateCardPurchaseEnabled({}, "", "CARD_CREATE");
    } catch (error) {
      result = error;
    }
    expect(result).toBe(true);
  });
  it("should throw 403 if partner is not configured to purchase card", async () => {
    getPartnerById.mockReturnValue(
      Promise.resolve({
        configuration: {
          features: { purchaseCard: false }
        }
      })
    );
    let result;
    try {
      result = await validateCardPurchaseEnabled({}, "", "CARD_CREATE");
    } catch (error) {
      result = error;
    }
    expect(result.status).toBe(statusCodes.FORBIDDEN);
  });
  it("should throw 403 if partner is configured to purchase card but not to create", async () => {
    getPartnerById.mockReturnValue(
      Promise.resolve({
        configuration: {
          features: { purchaseCard: true },
          services: { purchaseCardCreate: false }
        }
      })
    );
    let result;
    try {
      result = await validateCardPurchaseEnabled({}, "", "CARD_CREATE");
    } catch (error) {
      result = error;
    }
    expect(result.status).toBe(statusCodes.FORBIDDEN);
  });
  it("should throw 403 if partner is configured to purchase card but not to upgrade", async () => {
    getPartnerById.mockReturnValue(
      Promise.resolve({
        configuration: {
          features: { purchaseCard: true },
          services: { purchaseCardCreate: true, purchaseCardUpgrade: false }
        }
      })
    );
    let result;
    try {
      result = await validateCardPurchaseEnabled({}, "", "CARD_UPGRADE");
    } catch (error) {
      result = error;
    }
    expect(result.status).toBe(statusCodes.FORBIDDEN);
  });
});
