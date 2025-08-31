const server = require("./mocks/mockServer");
const request = require("supertest");
const DDB = require("../models/DDB");
const ApexxModel = require("../models/Apexx");
const SQS = require("../models/SQS");
const accountModel = require("../models/Account");
const {
  csUsPartnerDDBResponse,
  paymentDDBStripePendingPaymentResponse,
  paymentDDBStripeCompletePaymentResponse,
  paymentDDBStripeFailedPaymentResponse,
  csPartnerDDBResponse,
  paymentDDBApexxExpiredPaymentResponse,
  paymentDDBForInvalidContactResponse,
  paymentDDBApexxCapturedPaymentResponse,
  apexxModelCapturedPaymentResponse,
  apexxModelFailedPaymentResponse,
  paymentFailedDDBResponse,
  partnerDeatils,
  planDetails,
  paymentCorporateEwalletData
} = require("./mocks/paymentMock");

const SUCCESS = 200;
const BAD_REQUEST = 400;
const INVALID_FIELD = 40001;

afterEach(() => {
  jest.clearAllMocks();
  server.close();
});

afterAll(() => {
  server.close();
});

describe("Route: /v2/payment/payment-processor", () => {
  test("Should throw 40001 for invalid partner id", async () => {
    const response = await request(server)
      .get("/v2/payment/payment-processor")
      .set({ partnerid: "b1bf5bc-c2f8-ea11-a815-004801c" });
    expect(response.status).toBe(BAD_REQUEST);
    expect(response.body.error.code).toBe(INVALID_FIELD);
  });

  test("Should check if DDB called with proper data and return exact payment processor according to partner's regulated entity", async () => {
    const partnerDDBSpy = jest
      .spyOn(DDB, "getPartnerById")
      .mockReturnValue(Promise.resolve(csUsPartnerDDBResponse));

    const response = await request(server)
      .get("/v2/payment/payment-processor")
      .set({ partnerid: "b35ec7bc-c2f8-ea11-a815-00224801c499" });

    expect(partnerDDBSpy).toBeCalledWith(
      expect.anything(),
      "b35ec7bc-c2f8-ea11-a815-00224801c499"
    );
    expect(response.status).toBe(SUCCESS);
    expect(response.body.data.paymentProcessor).toBe("STRIPE");
  });

  test("Should check if DDB called with accurate data and return exact payment processor according to partner's regulated entity", async () => {
    const partnerDDBSpy = jest
      .spyOn(DDB, "getPartnerById")
      .mockReturnValue(Promise.resolve(csPartnerDDBResponse));

    const response = await request(server)
      .get("/v2/payment/payment-processor")
      .set({ partnerid: "3069a4cb-22df-4316-aeea-0e4f6d5daa8a" });

    expect(partnerDDBSpy).toBeCalledWith(
      expect.anything(),
      "3069a4cb-22df-4316-aeea-0e4f6d5daa8a"
    );
    expect(response.status).toBe(SUCCESS);
    expect(response.body.data.paymentProcessor).toBe("APEXX");
  });
});

describe("Route: /payments/confirm", () => {
  test("Should return proper response for pending transactions, response 200", async () => {
    const partnerDDBSpy = jest
      .spyOn(DDB, "getPartnerById")
      .mockReturnValue(Promise.resolve(csUsPartnerDDBResponse));

    const paymentItemDDBSpy = jest
      .spyOn(DDB, "getPaymentItem")
      .mockReturnValue(Promise.resolve(paymentDDBStripePendingPaymentResponse));

    const response = await request(server)
      .post("/payments/confirm")
      .set({
        contactid: "80f9bc14-3cf1-4516-859c-248278460787",
        partnerid: "b35ec7bc-c2f8-ea11-a815-00224801c499"
      })
      .send({ transactionId: "239641aa-d95e-46c2-b767-8431d3f4c48d" });
    expect(paymentItemDDBSpy).toBeCalledWith(expect.anything(), {
      contactId: "80f9bc14-3cf1-4516-859c-248278460787",
      paymentId: "239641aa-d95e-46c2-b767-8431d3f4c48d"
    });
    expect(response.body.data.isPaymentConfirmed).toBe(false);
    expect(partnerDDBSpy).toBeCalledWith(
      expect.anything(),
      "b35ec7bc-c2f8-ea11-a815-00224801c499"
    );
    expect(response.body.data.transactionStatus).toBe("Pending");
    expect(response.body.message).toBe(
      "Please wait, we are processing your payment"
    );
    expect(response.status).toBe(SUCCESS);
  });

  test("Should return proper response for complete transactions, response 200", async () => {
    const paymentItemDDBSpy = jest
      .spyOn(DDB, "getPaymentItem")
      .mockReturnValue(
        Promise.resolve(paymentDDBStripeCompletePaymentResponse)
      );

    const partnerDDBSpy = jest
      .spyOn(DDB, "getPartnerById")
      .mockReturnValue(Promise.resolve(csUsPartnerDDBResponse));

    const response = await request(server)
      .post("/payments/confirm")
      .set({
        contactid: "80f9bc14-3cf1-4516-859c-248278460787",
        partnerid: "b35ec7bc-c2f8-ea11-a815-00224801c499"
      })
      .send({ transactionId: "239641aa-d95e-46c2-b767-8431d3f4c48d" });

    expect(partnerDDBSpy).toBeCalledWith(
      expect.anything(),
      "b35ec7bc-c2f8-ea11-a815-00224801c499"
    );
    expect(paymentItemDDBSpy).toBeCalledWith(expect.anything(), {
      contactId: "80f9bc14-3cf1-4516-859c-248278460787",
      paymentId: "239641aa-d95e-46c2-b767-8431d3f4c48d"
    });
    expect(response.body.data.isPaymentConfirmed).toBe(true);
    expect(response.body.data.transactionStatus).toBe("Complete");
    expect(response.body.message).toBe("Your payment is successful");
    expect(response.status).toBe(SUCCESS);
  });

  test("Should return proper response with customer message for failed transactions, response 200", async () => {
    const partnerDDBSpy = jest
      .spyOn(DDB, "getPartnerById")
      .mockReturnValue(Promise.resolve(csUsPartnerDDBResponse));
    const paymentItemDDBSpy = jest
      .spyOn(DDB, "getPaymentItem")
      .mockReturnValue(Promise.resolve(paymentDDBStripeFailedPaymentResponse));

    const response = await request(server)
      .post("/payments/confirm")
      .set({
        contactid: "80f9bc14-3cf1-4516-859c-248278460787",
        partnerid: "b35ec7bc-c2f8-ea11-a815-00224801c499"
      })
      .send({ transactionId: "239641aa-d95e-46c2-b767-8431d3f4c48d" });

    expect(response.body.data.isPaymentConfirmed).toBe(false);
    expect(response.body.data.transactionStatus).toBe("Failed");
    expect(response.body.message).toBe(
      "Your payment was unsuccessful as the card is expired. Please use an alternative payment method."
    );
    expect(response.status).toBe(SUCCESS);

    expect(partnerDDBSpy).toBeCalledWith(
      expect.anything(),
      "b35ec7bc-c2f8-ea11-a815-00224801c499"
    );
    expect(paymentItemDDBSpy).toBeCalledWith(expect.anything(), {
      contactId: "80f9bc14-3cf1-4516-859c-248278460787",
      paymentId: "239641aa-d95e-46c2-b767-8431d3f4c48d"
    });
  });

  test("Should throw 400 for expired payment request", async () => {
    const paymentItemDDBSpy = jest
      .spyOn(DDB, "getPaymentItem")
      .mockReturnValue(Promise.resolve(paymentDDBApexxExpiredPaymentResponse));

    const partnerDDBSpy = jest
      .spyOn(DDB, "getPartnerById")
      .mockReturnValue(Promise.resolve(csPartnerDDBResponse));

    const response = await request(server)
      .post("/payments/confirm")
      .set({
        contactid: "80f9bc14-3cf1-4516-859c-24827846fc4a",
        partnerid: "3069a4cb-22df-4316-aeea-0e4f6d5daa8a"
      })
      .send({ transactionId: "710e2869-503b-420e-a641-700c891d1f60" });

    expect(partnerDDBSpy).toBeCalledWith(
      expect.anything(),
      "3069a4cb-22df-4316-aeea-0e4f6d5daa8a"
    );
    expect(paymentItemDDBSpy).toBeCalledWith(expect.anything(), {
      contactId: "80f9bc14-3cf1-4516-859c-24827846fc4a",
      paymentId: "710e2869-503b-420e-a641-700c891d1f60"
    });
    expect(response.body.data.title).toBe(
      "We are sorry, payment request is expired."
    );
    expect(response.body.message).toBe(
      "We are sorry, payment request is expired."
    );
    expect(response.status).toBe(BAD_REQUEST);
  });

  test("Should throw 400 for unassociated contact", async () => {
    jest
      .spyOn(DDB, "getPaymentItem")
      .mockReturnValue(Promise.resolve(paymentDDBForInvalidContactResponse));

    jest
      .spyOn(DDB, "getPartnerById")
      .mockReturnValue(Promise.resolve(csPartnerDDBResponse));

    const response = await request(server)
      .post("/payments/confirm")
      .set({
        contactid: "80f9bc14-3cf1-4516-859c-2482784612345",
        partnerid: "3069a4cb-22df-4316-aeea-0e4f6d5daa8a"
      })
      .send({ transactionId: "710e2869-503b-420e-a641-700c89a5de8q" });

    expect(response.body.message).toBe(
      "Requested transaction doesn't match with your account."
    );
    expect(response.status).toBe(BAD_REQUEST);
  });

  test("Should return proper response for captured payments, response 200", async () => {
    const paymentItemDDBSpy = jest
      .spyOn(DDB, "getPaymentItem")
      .mockReturnValue(Promise.resolve(paymentDDBApexxCapturedPaymentResponse));

    const partnerDDBSpy = jest
      .spyOn(DDB, "getPartnerById")
      .mockReturnValue(Promise.resolve(csPartnerDDBResponse));

    const apexxModelSpy = jest
      .spyOn(ApexxModel, "getPayment")
      .mockReturnValue(Promise.resolve(apexxModelCapturedPaymentResponse));

    const response = await request(server)
      .post("/payments/confirm")
      .set({
        contactid: "80f9bc14-3cf1-4516-859c-248278460c0f",
        partnerid: "3069a4cb-22df-4316-aeea-0e4f6d5daa8a"
      })
      .send({ transactionId: "710e2869-503b-420e-a641-1fe5d516b12d" });

    expect(partnerDDBSpy).toBeCalledWith(
      expect.anything(),
      "3069a4cb-22df-4316-aeea-0e4f6d5daa8a"
    );
    expect(paymentItemDDBSpy).toBeCalledWith(expect.anything(), {
      contactId: "80f9bc14-3cf1-4516-859c-248278460c0f",
      paymentId: "710e2869-503b-420e-a641-1fe5d516b12d"
    });
    expect(apexxModelSpy).toBeCalledWith(
      expect.anything(),
      "163c2869-503b-53ce-a641-700c89a708f",
      "LOAD"
    );

    expect(response.body.data.isPaymentConfirmed).toBe(true);
    expect(response.body.data.transactionStatus).toBe("Complete");
    expect(response.body.message).toBe("Your payment is successful");
    expect(response.status).toBe(SUCCESS);
  });

  test("Should return proper response for failed/cancelled payments, response 200", async () => {
    const updatePaymentItemDDBSpy = jest
      .spyOn(DDB, "updatePaymentItem")
      .mockReturnValue(Promise.resolve({}));

    const updateProcessorTransactionSQSSpy = jest
      .spyOn(SQS, "sendMessageCRMUpdateProcessorTransaction")
      .mockReturnValue(Promise.resolve({}));

    const paymentItemDDBSpy = jest
      .spyOn(DDB, "getPaymentItem")
      .mockReturnValue(Promise.resolve(paymentFailedDDBResponse));

    const apexxModelSpy = jest
      .spyOn(ApexxModel, "getPayment")
      .mockReturnValue(Promise.resolve(apexxModelFailedPaymentResponse));

    const partnerDDBSpy = jest
      .spyOn(DDB, "getPartnerById")
      .mockReturnValue(Promise.resolve(csPartnerDDBResponse));

    const response = await request(server)
      .post("/payments/confirm")
      .set({
        contactid: "80f9bc14-3cf1-4516-859c-248278460c0f",
        partnerid: "3069a4cb-22df-4316-aeea-0e4f6d5daa8a"
      })
      .send({ transactionId: "8afc2869-103b-a30e-764a-1fe5d516b9cd" });

    expect(partnerDDBSpy).toBeCalledWith(
      expect.anything(),
      "3069a4cb-22df-4316-aeea-0e4f6d5daa8a"
    );
    expect(paymentItemDDBSpy).toBeCalledWith(expect.anything(), {
      contactId: "80f9bc14-3cf1-4516-859c-248278460c0f",
      paymentId: "8afc2869-103b-a30e-764a-1fe5d516b9cd"
    });
    expect(apexxModelSpy).toBeCalledWith(
      expect.anything(),
      "64fcd869-503b-53ce-a641-700c89a18fc",
      "LOAD"
    );

    expect(updatePaymentItemDDBSpy).toBeCalledWith(
      expect.anything(),
      {
        paymentId: "8afc2869-103b-a30e-764a-1fe5d516b9cd",
        contactId: "80f9bc14-3cf1-4516-859c-248278460c0f"
      },
      { transactionStatus: "FAILED", isConfirmed: false }
    );

    expect(updateProcessorTransactionSQSSpy).toBeCalledWith(expect.anything(), {
      transactionId: "8afc2869-103b-a30e-764a-1fe5d516b9cd",
      transactionStatus: "FAILED"
    });
    expect(response.body.data.isPaymentConfirmed).toBe(false);
    expect(response.body.data.transactionStatus).toBe("FAILED");
    expect(response.body.message).toBe(
      "Your payment is cancelled / not yet confirmed. Please contact with support"
    );
    expect(response.status).toBe(SUCCESS);
  });
});

jest.mock("../models/User", () => {
  return {
    ...jest.requireActual("../models/User"),
    getById: jest
      .fn()
      .mockReturnValue(Promise.resolve({ preferredCardCurrency: "USD" }))
  };
});
describe("Route: /payments", () => {
  test("should throws an error when partner subsPaymentCorpWallet is false", async () => {
    jest
      .spyOn(DDB, "getPlanById")
      .mockReturnValue(Promise.resolve(planDetails));
    jest.spyOn(DDB, "getPartnerById").mockReturnValue(
      Promise.resolve({
        configuration: {
          services: {
            subsPaymentCorpWallet: false
          }
        }
      })
    );
    const response = await request(server)
      .post("/payments")
      .set({
        contactid: "0affae5c-a4b5-4cac-8959-6b172dd18c4c",
        partnerid: "da419b1a-2f8c-44b2-bc40-64174b93a2ed"
      })
      .send(paymentCorporateEwalletData);
    expect(response.status).toBe(BAD_REQUEST);
  });

  test("should returns the correct corporateWalletID and partnerContactID from partner config", async () => {
    jest
      .spyOn(DDB, "getPlanById")
      .mockReturnValue(Promise.resolve(planDetails));
    jest
      .spyOn(DDB, "getPartnerById")
      .mockReturnValue(Promise.resolve(partnerDeatils));
    const corporateWalletSpy = jest
      .spyOn(accountModel, "getCorpWalletDetails")
      .mockReturnValue(Promise.resolve({}));

    await request(server)
      .post("/payments")
      .set({
        contactid: "0affae5c-a4b5-4cac-8959-6b172dd18c4c",
        partnerid: "da419b1a-2f8c-44b2-bc40-64174b93a2ed"
      })
      .send(paymentCorporateEwalletData);
    expect(corporateWalletSpy.mock.calls[0][1]).toEqual( //NOSONAR
      partnerDeatils.corporateAccountId
    );
    expect(corporateWalletSpy.mock.calls[0][3]).toEqual(  //NOSONAR
      partnerDeatils.corporateContactId
    );
  });
});
