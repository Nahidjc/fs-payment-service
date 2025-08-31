const { isCardUpgradable } = require("../helpers/index");
const DDB = require("../models/DDB");
const { statusCodes } = require("au-helpers");
const { subscription, plan } = require("./mocks/cardPurchasesMock");
const { getShippingListMock } = require("./mocks/shippingConfigsMocks");
const { getShippingCost } = require("../utilities/cardPurchase");

describe("isCardUpgradable", () => {
  const appCtx = {};
  const preferredCardCurrency = "USD";
  const productRef = "sea_st_nv";
  const invalidProductRef = "ref12";
  const lowerTierCardProductRef = "Sea_pl_nv";
  const cardDesign = "13122";

  test("should return true if requested card is upgradable", async () => {
    jest.spyOn(DDB, "getPlanById").mockReturnValue(Promise.resolve(plan));

    const result = await isCardUpgradable(appCtx, {
      subscription,
      preferredCardCurrency,
      productRef,
      cardDesign
    });
    expect(result).toBe(true);
  });

  test("should throw error if requested card or current card is not found", async () => {
    let thrownError;
    try {
      jest.spyOn(DDB, "getPlanById").mockReturnValue(Promise.resolve(plan));
      await isCardUpgradable(appCtx, {
        subscription,
        preferredCardCurrency,
        invalidProductRef,
        cardDesign
      });
    } catch (e) {
      thrownError = e;
    }
    expect(thrownError.status).toEqual(statusCodes.BAD_REQUEST);
  });

  test("should throw error if no upgradable card is found", async () => {
    let thrownError;
    try {
      jest.spyOn(DDB, "getPlanById").mockReturnValue(Promise.resolve(plan));
      await isCardUpgradable(appCtx, {
        subscription,
        preferredCardCurrency,
        lowerTierCardProductRef,
        cardDesign
      });
    } catch (e) {
      thrownError = e;
    }
    expect(thrownError.status).toEqual(statusCodes.BAD_REQUEST);
  });

  test("should return an expected number value for cost from cardPurchase.getShippingCost", async () => {
    jest
      .spyOn(DDB, "getShippingList")
      .mockReturnValue(Promise.resolve(getShippingListMock));
    const appCtx = {},
      shipping = "Expedited",
      partnerId = "9adcf027-ac9d-49d7-8bc2-97a14f58d9ac",
      planCode = "T1";
    const result = await getShippingCost(appCtx, shipping, partnerId, planCode);
    expect(result).toBe(getShippingListMock[0].cost);
    expect(typeof result).toBe("number");
  });
});
