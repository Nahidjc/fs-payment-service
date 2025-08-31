const server = require("./mocks/mockServer");
const request = require("supertest");
const DDBModel = require("../models/DDB");
const AccountModel = require("../models/Account");
const UserModel = require("../models/User");
const CryptoModel = require("../models/Crypto");
const TOTPModel = require("../models/TOTP");
const CardModel = require("../models/Card");
const SubscriptionModel = require("../models/Subscription");
const cardPurchaseUtilities = require("../utilities/cardPurchase");
const {
  cryptoPaymentHeader,
  requestBodyExceptPreferredCardCurrency,
  requestBody,
  cardPurchaseCryptoDraft
} = require("./mocks/cardPurchasesMock");
const { statusCodes } = require("au-helpers");
const variables = require("../variables");

describe("route :: POST /v2/payment/crypto/account/card-purchase/initiate", () => {
  afterEach(() => {
    jest.clearAllMocks();
    server.close();
  });
  jest
    .spyOn(cardPurchaseUtilities, "validateCardPurchaseEnabled")
    .mockResolvedValue(true);
  it("Should throw 400 if preferredCardCurrency not provided while card create", async () => {
    const response = await request(server)
      .post("/v2/payment/crypto/account/card-purchase/initiate")
      .set(cryptoPaymentHeader)
      .send(requestBodyExceptPreferredCardCurrency);
    expect(response.status).toEqual(statusCodes.BAD_REQUEST);
  });
  it("Should throw 400 if payment type is wrong", async () => {
    const response = await request(server)
      .post("/v2/payment/crypto/account/card-purchase/initiate")
      .set(cryptoPaymentHeader)
      .send({ ...requestBody, ...{ paymentType: "WRONG_TYPE" } });
    expect(response.status).toEqual(statusCodes.BAD_REQUEST);
  });
  it("should throw 400 if user doesn't have active subscription", async () => {
    jest
      .spyOn(cardPurchaseUtilities, "validateCardPurchaseEnabled")
      .mockResolvedValue(true);
    jest
      .spyOn(DDBModel, "getUserSubscription")
      .mockResolvedValue({ statusText: "" });
    const response = await request(server)
      .post("/v2/payment/crypto/account/card-purchase/initiate")
      .set(cryptoPaymentHeader)
      .send(requestBody);
    expect(response.status).toEqual(statusCodes.BAD_REQUEST);
    expect(response.body.message).toEqual(
      "Contact doesn't have active subscription."
    );
  });
  it("should throw 400 if user already have active masterCard on create request", async () => {
    jest
      .spyOn(cardPurchaseUtilities, "validateCardPurchaseEnabled")
      .mockResolvedValue(true);
    jest
      .spyOn(DDBModel, "getUserSubscription")
      .mockResolvedValue({ statusText: "Active" });
    jest
      .spyOn(AccountModel, "getCardList")
      .mockResolvedValue([{ mockcard: "" }]);
    const response = await request(server)
      .post("/v2/payment/crypto/account/card-purchase/initiate")
      .set(cryptoPaymentHeader)
      .send(requestBody);
    expect(response.status).toEqual(statusCodes.BAD_REQUEST);
    expect(response.body.message).toEqual(
      "Contact already have active mastercard"
    );
  });
});

describe("route :: POST /v2/payment/crypto/account/card-purchase/initiate", () => {
  afterEach(() => {
    jest.clearAllMocks();
    server.close();
  });
  jest
    .spyOn(cardPurchaseUtilities, "validateCardPurchaseEnabled")
    .mockResolvedValue(true);

  it("should throw 400 if user doesn't have active masterCard on upgrade request", async () => {
    jest
      .spyOn(cardPurchaseUtilities, "validateCardPurchaseEnabled")
      .mockResolvedValue(true);
    jest
      .spyOn(DDBModel, "getUserSubscription")
      .mockResolvedValue({ statusText: "Active" });
    jest.spyOn(AccountModel, "getCardList").mockResolvedValue([]);
    const response = await request(server)
      .post("/v2/payment/crypto/account/card-purchase/initiate")
      .set(cryptoPaymentHeader)
      .send({ ...requestBody, ...{ paymentType: "CARD_UPGRADE" } });
    expect(response.status).toEqual(statusCodes.BAD_REQUEST);
    expect(response.body.message).toEqual(
      "Contact doesn't have active Mastercard"
    );
  });
  it("should set appropriate reference on upgrade request", async () => {
    jest
      .spyOn(cardPurchaseUtilities, "validateCardPurchaseEnabled")
      .mockResolvedValue(true);
    jest
      .spyOn(DDBModel, "getUserSubscription")
      .mockResolvedValue({ statusText: "Active" });
    jest
      .spyOn(AccountModel, "getCardList")
      .mockResolvedValue([{ mockcard: "" }]);
    jest
      .spyOn(UserModel, "getById")
      .mockResolvedValue({ preferredCardCurrency: "EUR" });
    jest
      .spyOn(cardPurchaseUtilities, "calculatePaymentAmount")
      .mockResolvedValue({ totalAmount: 499 });
    const cardPurchaseDebitSpy = jest
      .spyOn(CryptoModel, "cryptoDebitDraft")
      .mockResolvedValue(cardPurchaseCryptoDraft);
    await request(server)
      .post("/v2/payment/crypto/account/card-purchase/initiate")
      .set(cryptoPaymentHeader)
      .send({ ...requestBody, ...{ paymentType: "CARD_UPGRADE" } });
    expect(cardPurchaseDebitSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        reference: variables.cardPurchasePaymentReference.CARD_UPGRADE
      })
    );
  });
  it("should set appropriate reference on create request", async () => {
    jest
      .spyOn(cardPurchaseUtilities, "validateCardPurchaseEnabled")
      .mockResolvedValue(true);
    jest
      .spyOn(DDBModel, "getUserSubscription")
      .mockResolvedValue({ statusText: "Active" });
    jest.spyOn(AccountModel, "getCardList").mockResolvedValue([]);
    jest
      .spyOn(UserModel, "getById")
      .mockResolvedValue({ preferredCardCurrency: "EUR" });
    jest
      .spyOn(cardPurchaseUtilities, "calculatePaymentAmount")
      .mockResolvedValue({ totalAmount: 499 });
    const cardPurchaseDebitSpy = jest
      .spyOn(CryptoModel, "cryptoDebitDraft")
      .mockResolvedValue(cardPurchaseCryptoDraft);
    await request(server)
      .post("/v2/payment/crypto/account/card-purchase/initiate")
      .set(cryptoPaymentHeader)
      .send(requestBody);
    expect(cardPurchaseDebitSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        reference: variables.cardPurchasePaymentReference.CARD_CREATE
      })
    );
  });
  it("should set preferredCardCurrency of request body on create request", async () => {
    jest
      .spyOn(cardPurchaseUtilities, "validateCardPurchaseEnabled")
      .mockResolvedValue(true);
    jest
      .spyOn(DDBModel, "getUserSubscription")
      .mockResolvedValue({ statusText: "Active" });
    jest.spyOn(AccountModel, "getCardList").mockResolvedValue([]);
    jest
      .spyOn(UserModel, "getById")
      .mockResolvedValue({ preferredCardCurrency: "EUR" });
    const calculatePaymentAmountSpy = jest
      .spyOn(cardPurchaseUtilities, "calculatePaymentAmount")
      .mockResolvedValue({ totalAmount: 499 });
    await request(server)
      .post("/v2/payment/crypto/account/card-purchase/initiate")
      .set(cryptoPaymentHeader)
      .send(requestBody);
    expect(calculatePaymentAmountSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ preferredCardCurrency: "USD" })
    );
  });
});

describe("route :: POST /v2/payment/crypto/account/card-purchase", () => {
  afterEach(() => {
    jest.clearAllMocks();
    server.close();
  });
  it("should throw 400 if secret code is invalid", async () => {
    const response = await request(server)
      .post("/v2/payment/crypto/account/card-purchase")
      .set(cryptoPaymentHeader)
      .send({ draftId: "mock-id", secretCode: 123 });
    expect(response.status).toEqual(statusCodes.BAD_REQUEST);
  });
  it("should throw 400 if draftId not provided", async () => {
    const response = await request(server)
      .post("/v2/payment/crypto/account/card-purchase")
      .set(cryptoPaymentHeader)
      .send({ secretCode: 123456 });
    expect(response.status).toEqual(statusCodes.BAD_REQUEST);
  });
  it("should search and handle discount code if provided", async () => {
    jest
      .spyOn(TOTPModel, "main")
      .mockResolvedValue({ discountCode: "mock code" });
    const discountCodeSearchSpy = jest
      .spyOn(SubscriptionModel, "searchCardPurchaseDiscountCode")
      .mockResolvedValue({});
    const discountCodeHandleSpy = jest
      .spyOn(SubscriptionModel, "handleUsedDiscountCode")
      .mockResolvedValue({});
    await request(server)
      .post("/v2/payment/crypto/account/card-purchase")
      .set(cryptoPaymentHeader)
      .send({ draftId: "mock-id", secretCode: 123456 });
    expect(discountCodeSearchSpy).toHaveBeenCalled();
    expect(discountCodeHandleSpy).toHaveBeenCalled();
  });
  it("should update preferredCardCurrency on create request", async () => {
    jest.spyOn(TOTPModel, "main").mockResolvedValue({
      paymentType: "CARD_CREATE",
      preferredCardCurrency: "EUR",
      cryptoPaymentDraft: { id: "fake_id" }
    });
    jest
      .spyOn(CryptoModel, "cryptoDebit")
      .mockResolvedValue({ status: "DEBITED" });
    const updateCurrencySpy = jest
      .spyOn(UserModel, "updateUser")
      .mockImplementation();
    await request(server)
      .post("/v2/payment/crypto/account/card-purchase")
      .set(cryptoPaymentHeader)
      .send({ draftId: "mock-id", secretCode: 123456 });
    expect(updateCurrencySpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ preferredCardCurrency: "EUR" })
    );
  });
  it("should throw error if crypto payment is not completed", async () => {
    jest.spyOn(TOTPModel, "main").mockResolvedValue({
      cryptoPaymentDraft: { id: "fake_id" }
    });
    jest
      .spyOn(CryptoModel, "cryptoDebit")
      .mockResolvedValue({ status: "others" });
    const response = await request(server)
      .post("/v2/payment/crypto/account/card-purchase")
      .set(cryptoPaymentHeader)
      .send({ draftId: "mock-id", secretCode: 123456 });
    expect(response.status).toEqual(statusCodes.BAD_REQUEST);
    const errorCode = 40084;
    expect(response.body.error.code).toEqual(errorCode);
  });
  it("should set proper cardPurchaseEvent on create request", async () => {
    jest.spyOn(TOTPModel, "main").mockResolvedValue({
      preferredCardCurrency: "EUR",
      paymentType: "CARD_CREATE",
      cryptoPaymentDraft: { id: "id" }
    });
    jest
      .spyOn(CryptoModel, "cryptoDebit")
      .mockResolvedValue({ status: "DEBITED" });
    jest.spyOn(CardModel, "privateCreateCard").mockImplementation();
    jest.spyOn(UserModel, "updateUser").mockImplementation();
    jest
      .spyOn(SubscriptionModel, "updateCardDetailsInUserSubscription")
      .mockImplementation();
    const createHistorySpy = jest
      .spyOn(SubscriptionModel, "createHistoryRecord")
      .mockImplementation();
    await request(server)
      .post("/v2/payment/crypto/account/card-purchase")
      .set(cryptoPaymentHeader)
      .send({ draftId: "mock", secretCode: 112233 });
    expect(createHistorySpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        event: variables.subscriptionEvents.CREATE_CARD
      })
    );
  });
  it("should set proper cardPurchaseEvent on upgrade request", async () => {
    jest.spyOn(TOTPModel, "main").mockResolvedValue({
      paymentType: "CARD_UPGRADE",
      preferredCardCurrency: "EUR",
      cryptoPaymentDraft: { id: "fake_id" }
    });
    jest
      .spyOn(CryptoModel, "cryptoDebit")
      .mockResolvedValue({ status: "DEBITED" });
    jest.spyOn(UserModel, "updateUser").mockImplementation();
    jest.spyOn(CardModel, "privateCreateCard").mockImplementation();
    jest
      .spyOn(SubscriptionModel, "updateCardDetailsInUserSubscription")
      .mockImplementation();
    const createHistoryRecordSpy = jest
      .spyOn(SubscriptionModel, "createHistoryRecord")
      .mockImplementation();
    await request(server)
      .post("/v2/payment/crypto/account/card-purchase")
      .set(cryptoPaymentHeader)
      .send({ draftId: "mock-id", secretCode: 123456 });
    expect(createHistoryRecordSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        event: variables.subscriptionEvents.UPGRADE_CARD
      })
    );
  });
});
