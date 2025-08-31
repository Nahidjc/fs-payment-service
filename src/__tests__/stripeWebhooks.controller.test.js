const server = require("./mocks/mockServer");
const request = require("supertest");
const DDB = require("../models/DDB");
const UserModel = require("../models/User");
const TopupModel = require("../models/TopUp");
const virtualCardModel = require("../models/VirtualCard");
const SQS = require("../models/SQS");
const verifySignatureMiddleware = require("../middlewares/verifySignature");

const {
  userModelResponse,
  chargeSucceedWebhookBody,
  paymentProcessorTokenDDBResponse,
  paymentDDBResponse,
  paymentDDBForActivatingVirtualCardResponse,
  chargeSucceedWebhookBodyForActivatingVirtualCard,
  chargeFailedWebhookBody,
  paymentDDBForChargeFailedWebhookResponse
} = require("./mocks/topupCallbackMock");

const SUCCESS = 200;
const FEE_PERCENT = 0.15;
const AMOUNT_FORTY_TWO_POINT_FIVE = 42.5;
const AMOUNT_EIGHT_POINT_FIVE = 8.5;
const FEE_SEVEN_POINT_FIVE = 7.5;
const FEE_ONE_POINT_FIVE = 1.5;
const ZERO_TIMES_CALLED = 0;

afterEach(() => {
  jest.clearAllMocks();
  server.close();
});

afterAll(() => {
  server.close();
});

jest.mock("../models/TopUp.js");
jest.spyOn(verifySignatureMiddleware, "verifySignature").mockReturnValue(true);

describe("Callback route: /payment-processor/stripe/webhook/payment/top-up", () => {
  test("Should process callback of type: 'charge.succeeded' and parse callback request data properly, response 200", async () => {
    const paymentItemDDBSpy = jest
      .spyOn(DDB, "getPaymentItemByPaymentId")
      .mockReturnValue(Promise.resolve(paymentDDBResponse));

    const topUpPaymentSpy = jest
      .spyOn(TopupModel, "topUpPayment")
      .mockReturnValue(Promise.resolve({}));

    const updateProcessorTransactionSQSSpy = jest
      .spyOn(SQS, "sendMessageCRMUpdateProcessorTransaction")
      .mockReturnValue(Promise.resolve());

    const paymentProcessorTokenDDBSpy = jest
      .spyOn(DDB, "getPaymentProcessorToken")
      .mockReturnValue(Promise.resolve(paymentProcessorTokenDDBResponse));

    const userModelSpy = jest
      .spyOn(UserModel, "getById")
      .mockReturnValue(Promise.resolve(userModelResponse));

    const updatePaymentTokenRecordSQSSpy = jest
      .spyOn(SQS, "sendMessageCRMUpdatePaymentTokenRecord")
      .mockReturnValue(Promise.resolve({}));

    const updateCardTokenDDBSpy = jest
      .spyOn(DDB, "updateCardToken")
      .mockReturnValue(Promise.resolve({}));

    const updatePaymentItemDDBSpy = jest
      .spyOn(DDB, "updatePaymentItem")
      .mockReturnValue(Promise.resolve({}));

    const response = await request(server)
      .post("/payment-processor/stripe/webhook/payment")
      .send(chargeSucceedWebhookBody);

    expect(response.status).toBe(SUCCESS);

    expect(paymentItemDDBSpy).toBeCalledWith(
      expect.anything(),
      "239641aa-d95e-46c2-b767-8431d3f4c48d"
    );

    expect(updatePaymentItemDDBSpy).toBeCalledWith(
      expect.anything(),
      {
        paymentId: "239641aa-d95e-46c2-b767-8431d3f4c48d",
        contactId: "80f9bc14-3cf1-4516-859c-248278460787"
      },
      { transactionStatus: "Captured" }
    );

    expect(userModelSpy).toBeCalledWith(
      expect.anything(),
      "80f9bc14-3cf1-4516-859c-248278460787"
    );

    expect(updatePaymentItemDDBSpy).toBeCalledWith(
      expect.anything(),
      {
        paymentId: "239641aa-d95e-46c2-b767-8431d3f4c48d",
        contactId: "80f9bc14-3cf1-4516-859c-248278460787"
      },
      {
        transactionStatus: "Complete",
        chargeId: "ch_3MOJCNBbGkpBeTK81JtI8Gf1",
        avsCheck: "address_line1_check: pass, address_postal_code_check: pass",
        cvcCheck: null,
        isConfirmed: true
      }
    );

    expect(updateProcessorTransactionSQSSpy).toBeCalledWith(expect.anything(), {
      transactionId: "239641aa-d95e-46c2-b767-8431d3f4c48d",
      transactionStatus: "Complete",
      chargeId: "ch_3MOJCNBbGkpBeTK81JtI8Gf1",
      avsCheck: "address_line1_check: pass, address_postal_code_check: pass",
      cvcCheck: null,
      isConfirmed: true
    });

    expect(topUpPaymentSpy).toBeCalledWith(
      expect.anything(),
      {
        accountId: "bfc9503b-79f7-ec11-82e6-002248428616",
        amount: AMOUNT_FORTY_TWO_POINT_FIVE,
        fee: FEE_SEVEN_POINT_FIVE,
        feePercent: FEE_PERCENT,
        paymentProcessorTransactionId: "239641aa-d95e-46c2-b767-8431d3f4c48d"
      },
      {
        contactId: "80f9bc14-3cf1-4516-859c-248278460787",
        partnerId: "b35ec7bc-c2f8-ea11-a815-00224801c499"
      }
    );

    expect(paymentProcessorTokenDDBSpy).toBeCalledWith(expect.anything(), {
      tokenId: "10dbbf70-8f4c-4a27-8d5a-db127f5d93d0",
      contactId: "80f9bc14-3cf1-4516-859c-248278460787"
    });

    expect(updateCardTokenDDBSpy).toBeCalledWith(
      expect.anything(),
      {
        tokenId: "10dbbf70-8f4c-4a27-8d5a-db127f5d93d0",
        contactId: "80f9bc14-3cf1-4516-859c-248278460787"
      },
      { cardSaved: true }
    );

    expect(updatePaymentTokenRecordSQSSpy).toBeCalledWith(expect.anything(), {
      tokenId: "10dbbf70-8f4c-4a27-8d5a-db127f5d93d0",
      cardSaved: true
    });
  });

  test("Should process callback of type: 'charge.succeeded' for activating virtual card, response 200", async () => {
    const userModelSpy = jest
      .spyOn(UserModel, "getById")
      .mockReturnValue(Promise.resolve(userModelResponse));

    const paymentItemDDBSpy = jest
      .spyOn(DDB, "getPaymentItemByPaymentId")
      .mockReturnValue(
        Promise.resolve(paymentDDBForActivatingVirtualCardResponse)
      );
    const updateProcessorTransactionSQSSpy = jest
      .spyOn(SQS, "sendMessageCRMUpdateProcessorTransaction")
      .mockReturnValue(Promise.resolve());

    const topUpPaymentSpy = jest
      .spyOn(TopupModel, "topUpPayment")
      .mockReturnValue(Promise.resolve({}));

    const paymentProcessorTokenDDBSpy = jest
      .spyOn(DDB, "getPaymentProcessorToken")
      .mockReturnValue(Promise.resolve(paymentProcessorTokenDDBResponse));

    const updatePaymentTokenRecordSQSSpy = jest
      .spyOn(SQS, "sendMessageCRMUpdatePaymentTokenRecord")
      .mockReturnValue(Promise.resolve({}));

    const updateTxnDetailsDDBSpy = jest
      .spyOn(DDB, "updatePaymentItem")
      .mockReturnValue(Promise.resolve({}));

    const activateVirtualCardSpy = jest
      .spyOn(virtualCardModel, "activateVirtualCard")
      .mockReturnValue(Promise.resolve({}));

    const updateCardTokenDDBSpy = jest
      .spyOn(DDB, "updateCardToken")
      .mockReturnValue(Promise.resolve({}));

    const response = await request(server)
      .post("/payment-processor/stripe/webhook/payment")
      .send(chargeSucceedWebhookBodyForActivatingVirtualCard);
    expect(response.status).toBe(SUCCESS);

    expect(paymentItemDDBSpy).toBeCalledWith(
      expect.anything(),
      "239641aa-d95e-46c2-b767-8431d3f4c48d"
    );

    expect(updateTxnDetailsDDBSpy).toBeCalledWith(
      expect.anything(),
      {
        paymentId: "239641aa-d95e-46c2-b767-8431d3f4c48d",
        contactId: "80f9bc14-3cf1-4516-859c-248278460787"
      },
      { transactionStatus: "Captured" }
    );

    expect(topUpPaymentSpy).toBeCalledWith(
      expect.anything(),
      {
        accountId: "bfc9503b-79f7-ec11-82e6-002248428616",
        amount: AMOUNT_EIGHT_POINT_FIVE,
        fee: FEE_ONE_POINT_FIVE,
        feePercent: FEE_PERCENT,
        paymentProcessorTransactionId: "239641aa-d95e-46c2-b767-8431d3f4c48d"
      },
      {
        contactId: "80f9bc14-3cf1-4516-859c-248278460787",
        partnerId: "b35ec7bc-c2f8-ea11-a815-00224801c499"
      }
    );

    expect(userModelSpy).toBeCalledWith(
      expect.anything(),
      "80f9bc14-3cf1-4516-859c-248278460787"
    );

    expect(activateVirtualCardSpy).toBeCalledWith(expect.anything(), {
      accountId: "bfc9503b-79f7-ec11-82e6-002248428616",
      contactId: "80f9bc14-3cf1-4516-859c-248278460787",
      partnerId: "b35ec7bc-c2f8-ea11-a815-00224801c499"
    });

    expect(updateProcessorTransactionSQSSpy).toBeCalledWith(expect.anything(), {
      transactionId: "239641aa-d95e-46c2-b767-8431d3f4c48d",
      transactionStatus: "Complete",
      chargeId: "ch_3MOJCNBbGkpBeTK81JtI8Gf1",
      avsCheck: "address_line1_check: pass, address_postal_code_check: pass",
      cvcCheck: null,
      isConfirmed: true
    });

    expect(updateTxnDetailsDDBSpy).toBeCalledWith(
      expect.anything(),
      {
        paymentId: "239641aa-d95e-46c2-b767-8431d3f4c48d",
        contactId: "80f9bc14-3cf1-4516-859c-248278460787"
      },
      {
        transactionStatus: "Complete",
        chargeId: "ch_3MOJCNBbGkpBeTK81JtI8Gf1",
        avsCheck: "address_line1_check: pass, address_postal_code_check: pass",
        cvcCheck: null,
        isConfirmed: true
      }
    );

    expect(updateCardTokenDDBSpy).toBeCalledWith(
      expect.anything(),
      {
        tokenId: "10dbbf70-8f4c-4a27-8d5a-db127f5d93d0",
        contactId: "80f9bc14-3cf1-4516-859c-248278460787"
      },
      { cardSaved: true }
    );

    expect(paymentProcessorTokenDDBSpy).toBeCalledWith(expect.anything(), {
      tokenId: "10dbbf70-8f4c-4a27-8d5a-db127f5d93d0",
      contactId: "80f9bc14-3cf1-4516-859c-248278460787"
    });

    expect(updatePaymentTokenRecordSQSSpy).toBeCalledWith(expect.anything(), {
      tokenId: "10dbbf70-8f4c-4a27-8d5a-db127f5d93d0",
      cardSaved: true
    });
  });

  test("Should process callback of type: 'charge.failed' and parse callback request data properly, response 200", async () => {
    const updateProcessorTransactionSQSSpy = jest
      .spyOn(SQS, "sendMessageCRMUpdateProcessorTransaction")
      .mockReturnValue(Promise.resolve());

    const paymentItemDDBSpy = jest
      .spyOn(DDB, "getPaymentItemByPaymentId")
      .mockReturnValue(
        Promise.resolve(paymentDDBForChargeFailedWebhookResponse)
      );

    const updatePaymentItemDDBSpy = jest
      .spyOn(DDB, "updatePaymentItem")
      .mockReturnValue(Promise.resolve({}));

    const response = await request(server)
      .post("/payment-processor/stripe/webhook/payment")
      .send(chargeFailedWebhookBody);

    expect(paymentItemDDBSpy).toBeCalledWith(
      expect.anything(),
      "56dc7930-c799-4ae5-ac48-98eab8aefacd"
    );

    expect(updatePaymentItemDDBSpy).toBeCalledWith(
      expect.anything(),
      {
        paymentId: "56dc7930-c799-4ae5-ac48-98eab8aefacd",
        contactId: "80f9bc14-3cf1-4516-859c-248278460787"
      },
      {
        reference: "pi_3MMTZ5BbGkpBeTK80JlzjfxQ",
        transactionStatus: "Failed",
        chargeId: "ch_3MMTZ5BbGkpBeTK80tUDC4EA",
        avsCheck:
          "address_line1_check: unavailable, address_postal_code_check: unavailable",
        cvcCheck: "unavailable",
        failureCode: "card_declined;merchant_blacklist",
        failureReason:
          "Your card was declined.;not_sent_to_network;blocked;Stripe blocked this payment.",
        isConfirmed: true
      }
    );

    expect(updateProcessorTransactionSQSSpy).toBeCalledWith(expect.anything(), {
      transactionId: "56dc7930-c799-4ae5-ac48-98eab8aefacd",
      reference: "pi_3MMTZ5BbGkpBeTK80JlzjfxQ",
      transactionStatus: "Failed",
      chargeId: "ch_3MMTZ5BbGkpBeTK80tUDC4EA",
      avsCheck:
        "address_line1_check: unavailable, address_postal_code_check: unavailable",
      cvcCheck: "unavailable",
      failureCode: "card_declined;merchant_blacklist",
      failureReason:
        "Your card was declined.;not_sent_to_network;blocked;Stripe blocked this payment.",
      isConfirmed: true
    });

    expect(response.status).toBe(SUCCESS);
  });

  test("Should skip processing for any other types of webhook request, response 200", async () => {
    jest.spyOn(DDB, "getPaymentItemByPaymentId");
    jest.spyOn(DDB, "updatePaymentItem");
    jest.spyOn(SQS, "sendMessageCRMUpdateProcessorTransaction");
    jest.spyOn(UserModel, "getById");

    const response = await request(server)
      .post("/payment-processor/stripe/webhook/payment")
      .send({});

    expect(UserModel.getById.mock.calls.length).toBe(ZERO_TIMES_CALLED);
    expect(DDB.getPaymentItemByPaymentId.mock.calls.length).toBe(
      ZERO_TIMES_CALLED
    );
    expect(DDB.updatePaymentItem.mock.calls.length).toBe(ZERO_TIMES_CALLED);
    expect(SQS.sendMessageCRMUpdateProcessorTransaction.mock.calls.length).toBe(
      ZERO_TIMES_CALLED
    );
    expect(response.status).toBe(SUCCESS);
  });
});
