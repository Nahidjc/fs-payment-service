const server = require("./mocks/mockServer");
const request = require("supertest");
const DDB = require("../models/DDB");
const UserModel = require("../models/User");
const CRM = require("../models/CRM");
const ApexxModel = require("../models/Apexx");
const Stripe = require("../models/Stripe");
const variables = require("../variables/index");
const SQS = require("../models/SQS");
const uuidV4 = require("uuid/v4");

const {
  inactiveUserDetails,
  activeUserDetails,
  userSubscription,
  stripePaymentProcessor,
  plan,
  stripeAmexCardTokenDetails,
  stripeMasterCardTokenDetails,
  stripeCardTokenList,
  paymentIntentSuccessResponse,
  apexPaymentProcessorToken,
  stripeSavedCardTokenDetails,
  nonUsUserDetails,
  nonUsUserSubscription,
  vipT3PlanDetails,
  flaggedUserDetails,
  apexxPaymentProcessor,
  flaggedCountryDetails,
  countryDetails,
  stripeCustomerDetails
} = require("./mocks/manualRecurringPaymentMock");

const SUCCESS = 200;
const BAD_REQUEST = 400;
const FORBIDDEN = 403;
const NOT_FOUND = 404;

const INVALID_FIELD = 40001;
const FORBIDDEN_TOPUP = 40301;
const SUBSCRIPTION_NOT_FOUND = 40415;
const PAYMENT_PROCESSOR_ERROR = 40411;
const TOKEN_VALIDATION_ERROR = 40085;
const UNASSOCIATED_PAYMENT_PROCESSOR_TOKEN = 40052;
const UNSUPPORTED_CARD_PAYMENT = 40053;
const UNSUPPORTED_CARD_BRAND = 40087;

const RECURRING_FEE_PREMIER_T2 = 65;
const RECURRING_FEE_VIP_T3 = 95;
const CONTACT_ID_US_USER = "9ff9471b-735e-46c2-9c88-80c2dd523400";
const CONTACT_ID_NONUS_USER = "b5c2e31f-392b-4d50-803c-46c164bc5e17";
const PARTNER_ID_CS = "3069a4cb-22df-4316-aeea-0e4f6d5daa8a";
const PARTNER_ID_CS_US = "b35ec7bc-c2f8-ea11-a815-00224801c499";

afterEach(() => {
  jest.clearAllMocks();
  server.close();
});

afterAll(() => {
  server.close();
});

jest.mock("../models/User.js");
jest.mock("uuid/v4");
const mockUUID = "12fc6a63-ce43-424a-8863-3acff538d8d1";
uuidV4.mockImplementation(() => mockUUID);

describe("Route: Post /v2/payments/membership/re-sub/card", () => {
  UserModel.getById.mockReturnValue(Promise.resolve(activeUserDetails));
  jest
    .spyOn(DDB, "getUserSubscription")
    .mockReturnValue(Promise.resolve(userSubscription));
  jest
    .spyOn(CRM, "getPaymentProcessors")
    .mockReturnValue(Promise.resolve(stripePaymentProcessor));
  jest.spyOn(DDB, "getPlanById").mockReturnValue(Promise.resolve(plan));

  afterEach(()=>{
    jest.clearAllMocks();
  });

  test("Should throw 40001 for missing paymentReference", async () => {
    const response = await request(server)
      .post("/v2/payments/membership/re-sub/card")
      .set({
        contactid: CONTACT_ID_US_USER,
        partnerid: PARTNER_ID_CS_US
      })
      .send({});
    expect(response.status).toBe(BAD_REQUEST);
    expect(response.body.error.code).toBe(INVALID_FIELD);
  });

  test("Should throw 40301 if user is not active", async () => {
    const userSpy = UserModel.getById.mockReturnValueOnce(
      Promise.resolve(inactiveUserDetails)
    );
    const response = await request(server)
      .post("/v2/payments/membership/re-sub/card")
      .set({
        contactid: CONTACT_ID_US_USER,
        partnerid: PARTNER_ID_CS_US
      })
      .send({
        paymentReference: "STRIPE"
      });
    expect(response.status).toBe(FORBIDDEN);
    expect(response.body.error.code).toBe(FORBIDDEN_TOPUP);
    expect(userSpy).toBeCalledWith(expect.anything(), CONTACT_ID_US_USER);
  });

  test("Should throw 40415 if user subscription doesn't exists", async () => {
    const userSubscriptionSpy = jest
      .spyOn(DDB, "getUserSubscription")
      .mockReturnValueOnce({});
    const response = await request(server)
      .post("/v2/payments/membership/re-sub/card")
      .set({
        contactid: CONTACT_ID_US_USER,
        partnerid: PARTNER_ID_CS_US
      })
      .send({
        paymentReference: "STRIPE"
      });
    expect(response.status).toBe(NOT_FOUND);
    expect(response.body.error.code).toBe(SUBSCRIPTION_NOT_FOUND);
    expect(userSubscriptionSpy).toBeCalledWith(
      expect.anything(),
      CONTACT_ID_US_USER
    );
  });

  test("Should throw 40411 if payment processor isn't found", async () => {
    const paymentProcessorSpy = jest
      .spyOn(CRM, "getPaymentProcessors")
      .mockReturnValueOnce(Promise.resolve({}));
    const response = await request(server)
      .post("/v2/payments/membership/re-sub/card")
      .set({
        contactid: CONTACT_ID_US_USER,
        partnerid: PARTNER_ID_CS_US
      })
      .send({
        paymentReference: "STRIPE"
      });
    expect(response.status).toBe(NOT_FOUND);
    expect(response.body.error.code).toBe(PAYMENT_PROCESSOR_ERROR);
    expect(paymentProcessorSpy).toBeCalledWith(
      expect.anything(),
      PARTNER_ID_CS_US,
      "SUBSCRIPTION",
      "CARD",
      "STRIPE"
    );
  });
  //Stripe re-sub with unsaved card
  test("Should throw 40085 if stripe token isn't provided", async () => {
    const response = await request(server)
      .post("/v2/payments/membership/re-sub/card")
      .set({
        contactid: CONTACT_ID_US_USER,
        partnerid: PARTNER_ID_CS_US
      })
      .send({
        paymentReference: "STRIPE"
      });

    expect(response.status).toBe(BAD_REQUEST);
    expect(response.body.error.code).toBe(TOKEN_VALIDATION_ERROR);
  });

  test("Should throw 40087 if card brand is unsupported", async () => {
    const stripeSpy = jest
      .spyOn(Stripe, "getCardInfo")
      .mockResolvedValueOnce(Promise.resolve(stripeAmexCardTokenDetails));

    const response = await request(server)
      .post("/v2/payments/membership/re-sub/card")
      .set({
        contactid: CONTACT_ID_US_USER,
        partnerid: PARTNER_ID_CS_US
      })
      .send({
        paymentReference: "STRIPE",
        token: "tok_1MjcLuBbGkpBeTK8agUr0lEB"
      });
    expect(response.status).toBe(BAD_REQUEST);
    expect(response.body.error.code).toBe(UNSUPPORTED_CARD_BRAND);
    expect(stripeSpy).toBeCalledWith(
      expect.anything(),
      "tok_1MjcLuBbGkpBeTK8agUr0lEB"
    );
  });

  test("Should create customer and associate card and create payment processor token if stripe card token list is empty", async () => {
    const cardTokenExpectedInput = {
      cardFingerprint: "0w1YnVwT2sfgw7MS",
      cardId: "card_1Miu8uBbGkpBeTK8OorFfAto",
      cardNumber: "4444",
      cardSaved: false,
      cardType: "MasterCard",
      contactId: CONTACT_ID_US_USER,
      expiryMonth: 2,
      expiryYear: 2034,
      externalCustomerId: "cus_NWx7brrK5hh7OC",
      issuingCountry: "US",
      paymentProcessorId: "78743574-74a8-ed11-aad1-6045bd0e7988",
      token: "tok_1Miu8uBbGkpBeTK8aI7su17u",
      tokenId: expect.anything()
    };
    jest.spyOn(DDB, "getStripeCardTokens").mockReturnValueOnce(Promise.resolve([]));
    jest
      .spyOn(Stripe, "getCardInfo")
      .mockResolvedValueOnce(Promise.resolve(stripeMasterCardTokenDetails));

    const addCustomerSpy = jest
      .spyOn(Stripe, "addCustomer")
      .mockResolvedValueOnce(Promise.resolve(stripeCustomerDetails));

    const createCardTokenDDBSpy = jest
      .spyOn(DDB, "createCardToken")
      .mockReturnValueOnce(Promise.resolve({}));
    const createPaymentTokenCRMSpy = jest
      .spyOn(CRM, "createPaymentTokenRecord")
      .mockReturnValueOnce(Promise.resolve({}));

    jest.spyOn(DDB, "createPaymentItem").mockReturnValueOnce(Promise.resolve({}));
    jest
      .spyOn(CRM, "createPaymentTransactionRecord")
      .mockReturnValueOnce(Promise.resolve({}));
    jest
      .spyOn(Stripe, "createPaymentIntent")
      .mockResolvedValueOnce(Promise.resolve({}));

    const response = await request(server)
      .post("/v2/payments/membership/re-sub/card")
      .set({
        contactid: CONTACT_ID_US_USER,
        partnerid: PARTNER_ID_CS_US
      })
      .send({
        paymentReference: "STRIPE",
        token: "tok_1Miu8uBbGkpBeTK8aI7su17u"
      });
    expect(response.status).toBe(SUCCESS);

    expect(addCustomerSpy).toBeCalledWith(expect.anything(), {
      name: "RFT CS TEST",
      email: "rft-cs-stripe@mailinator.com",
      token: "tok_1Miu8uBbGkpBeTK8aI7su17u",
      phone: "+8801854752245",
      addressLine1: "10 Downing Street",
      city: "DC",
      state: "Washington",
      countryCode: "US"
    });

    expect(createCardTokenDDBSpy).toBeCalledWith(expect.anything(), {
      ...cardTokenExpectedInput,
      cardCvcCheck: "unchecked",
      cardId: "card_1Miu8uBbGkpBeTK8OorFfAto",
      cardLast4Digits: "4444",
      cardNumber: "************4444",
      cardSaved: false,
      defaultCard: false,
      isActive: true,
      partnerId: PARTNER_ID_CS_US,
      paymentProcessor: "Stripe",
      paymentProcessorId: "78743574-74a8-ed11-aad1-6045bd0e7988",
      paymentService: "RE_SUBSCRIPTION",
    });

    expect(createPaymentTokenCRMSpy).toBeCalledWith(expect.anything(), {
      ...cardTokenExpectedInput
    });
  });

  test("Should initiate payment intent and send proper response", async () => {
    const createTxnRecordExpectedInput = {
      amount: RECURRING_FEE_PREMIER_T2,
      contactId: CONTACT_ID_US_USER,
      currencyCode: "USD",
      paymentMethod: "CREDITCARD",
      paymentProcessor: "Stripe",
      paymentProcessorId: "78743574-74a8-ed11-aad1-6045bd0e7988",
      planId: "42e4022d-a0fd-ea11-a812-00224801cd38",
      reference: mockUUID,
      tokenId: mockUUID,
      transactionId: mockUUID,
      transactionStatus: "Pending",
      transactionType: "RE_SUBSCRIPTION"
    };
    jest
      .spyOn(Stripe, "getCardInfo")
      .mockResolvedValueOnce(Promise.resolve(stripeMasterCardTokenDetails));

    jest
      .spyOn(DDB, "getStripeCardTokens")
      .mockReturnValueOnce(Promise.resolve(stripeCardTokenList));

    const cardAssociationSpy = jest
      .spyOn(Stripe, "associateCustomerAndCard")
      .mockResolvedValueOnce(Promise.resolve({}));

    jest.spyOn(DDB, "createCardToken").mockReturnValueOnce(Promise.resolve({}));
    jest
      .spyOn(CRM, "createPaymentTokenRecord")
      .mockReturnValueOnce(Promise.resolve({}));

    const paymentItemDDBSpy = jest
      .spyOn(DDB, "createPaymentItem")
      .mockReturnValueOnce(Promise.resolve({}));
    const paymentRecordCRMSpy = jest
      .spyOn(CRM, "createPaymentTransactionRecord")
      .mockReturnValueOnce(Promise.resolve({}));

    const paymentIntentSpy = jest
      .spyOn(Stripe, "createPaymentIntent")
      .mockResolvedValueOnce(paymentIntentSuccessResponse);

    const response = await request(server)
      .post("/v2/payments/membership/re-sub/card")
      .set({
        contactid: CONTACT_ID_US_USER,
        partnerid: PARTNER_ID_CS_US
      })
      .send({
        paymentReference: "STRIPE",
        token: "tok_1Miu8uBbGkpBeTK8aI7su17u"
      });
    expect(response.status).toBe(SUCCESS);
    expect(response.body.data.paymentStatus).toBe("requires_action");
    expect(response.body.message).toBe("Recurring payment created");
    expect(cardAssociationSpy).toBeCalledWith(expect.anything(), {
      customerId: "cus_NOFwfWBiDIobEo",
      token: "tok_1Miu8uBbGkpBeTK8aI7su17u"
    });
    expect(paymentItemDDBSpy).toBeCalledWith(expect.anything(), {
      ...createTxnRecordExpectedInput
    });
    expect(paymentRecordCRMSpy).toBeCalledWith(expect.anything(), {
      ...createTxnRecordExpectedInput
    });
    expect(paymentIntentSpy).toBeCalledWith(expect.anything(), {
      amount: RECURRING_FEE_PREMIER_T2,
      cardId: "card_1Miu8uBbGkpBeTK8OorFfAto",
      currency: "USD",
      customerId: "cus_NOFwfWBiDIobEo",
      metadata: {
        transactionId: expect.anything(),
        transactionType: "RE_SUBSCRIPTION",
        manualResub: true
      }
    });
  });

  //Stripe re-sub with saved card
  test("Should throw 40052 if payment processor token doesn't exists for contact", async () => {
    const paymentProcessorTokenDDBSpy = jest
      .spyOn(DDB, "getPaymentProcessorToken")
      .mockReturnValueOnce(Promise.resolve({}));
    const response = await request(server)
      .post("/v2/payments/membership/re-sub/card")
      .set({
        contactid: CONTACT_ID_US_USER,
        partnerid: PARTNER_ID_CS_US
      })
      .send({
        paymentReference: "STRIPE",
        tokenId: "34a26ebe-bb8f-4e69-bdef-57d249251915"
      });
    expect(response.status).toBe(BAD_REQUEST);
    expect(response.body.error.code).toBe(UNASSOCIATED_PAYMENT_PROCESSOR_TOKEN);

    expect(paymentProcessorTokenDDBSpy).toBeCalledWith(expect.anything(), {
      contactId: CONTACT_ID_US_USER,
      tokenId: "34a26ebe-bb8f-4e69-bdef-57d249251915"
    });
  });

  test("Should throw 40085 if payment processor association fails", async () => {
    const paymentProcessorTokenDDBSpy = jest
      .spyOn(DDB, "getPaymentProcessorToken")
      .mockReturnValueOnce(Promise.resolve(apexPaymentProcessorToken));
    const response = await request(server)
      .post("/v2/payments/membership/re-sub/card")
      .set({
        contactid: CONTACT_ID_US_USER,
        partnerid: PARTNER_ID_CS_US
      })
      .send({
        paymentReference: "STRIPE",
        tokenId: "6690b997-198b-4c71-8069-4b310bee4cab"
      });
    expect(response.status).toBe(BAD_REQUEST);
    expect(response.body.error.code).toBe(TOKEN_VALIDATION_ERROR);
    expect(paymentProcessorTokenDDBSpy).toBeCalledWith(expect.anything(), {
      contactId: CONTACT_ID_US_USER,
      tokenId: "6690b997-198b-4c71-8069-4b310bee4cab"
    });
  });

  test("Should initiate payment intent with saved card token and send proper response", async () => {
    const createTxnRecordExpectedInput = {
      amount: RECURRING_FEE_PREMIER_T2,
      contactId: CONTACT_ID_US_USER,
      currencyCode: "USD",
      paymentMethod: "CREDITCARD",
      paymentProcessor: "Stripe",
      paymentProcessorId: "78743574-74a8-ed11-aad1-6045bd0e7988",
      planId: "42e4022d-a0fd-ea11-a812-00224801cd38",
      reference: mockUUID,
      tokenId: "10dbbf70-8f4c-4a27-8d5a-db127f5d93d0",
      transactionId: mockUUID,
      transactionStatus: "Pending",
      transactionType: "RE_SUBSCRIPTION"
    };
    jest
      .spyOn(DDB, "getPaymentProcessorToken")
      .mockReturnValueOnce(Promise.resolve(stripeSavedCardTokenDetails));

    const paymentItemDDBSpy = jest
      .spyOn(DDB, "createPaymentItem")
      .mockReturnValueOnce(Promise.resolve({}));
    const paymentRecordCRMSpy = jest
      .spyOn(CRM, "createPaymentTransactionRecord")
      .mockReturnValueOnce(Promise.resolve({}));

    const paymentIntentSpy = jest
      .spyOn(Stripe, "createPaymentIntent")
      .mockResolvedValueOnce(paymentIntentSuccessResponse);

    const response = await request(server)
      .post("/v2/payments/membership/re-sub/card")
      .set({
        contactid: CONTACT_ID_US_USER,
        partnerid: PARTNER_ID_CS_US
      })
      .send({
        paymentReference: "STRIPE",
        tokenId: "10dbbf70-8f4c-4a27-8d5a-db127f5d93d0"
      });
    expect(response.status).toBe(SUCCESS);
    expect(response.body.data.paymentStatus).toBe("requires_action");
    expect(response.body.message).toBe("Recurring payment created");

    expect(paymentItemDDBSpy).toBeCalledWith(expect.anything(), {
      ...createTxnRecordExpectedInput
    });
    expect(paymentRecordCRMSpy).toBeCalledWith(expect.anything(), {
      ...createTxnRecordExpectedInput
    });
    expect(paymentIntentSpy).toBeCalledWith(expect.anything(), {
      amount: RECURRING_FEE_PREMIER_T2,
      currency: "USD",
      customerId: "cus_Mpso5pIImPq3jk",
      cardId: "card_1M6Cs9LkdOyF8M9zaZWwX2LD",
      metadata: {
        transactionId: expect.anything(),
        transactionType: "RE_SUBSCRIPTION",
        manualResub: true
      }
    });
  });

  //Apexx re-sub payment
  test("Should throw 40053 if apexx payment is disabled for user country", async () => {
    const countryISODDBSpy = jest
      .spyOn(DDB, "getCountryByISO2")
      .mockResolvedValueOnce(flaggedCountryDetails);
    UserModel.getById.mockReturnValueOnce(Promise.resolve(flaggedUserDetails));
    jest
      .spyOn(DDB, "getUserSubscription")
      .mockReturnValueOnce(Promise.resolve(nonUsUserSubscription));
    jest
      .spyOn(DDB, "getPlanById")
      .mockReturnValueOnce(Promise.resolve(vipT3PlanDetails));
    jest
      .spyOn(CRM, "getPaymentProcessors")
      .mockReturnValueOnce(Promise.resolve(apexxPaymentProcessor));

    const response = await request(server)
      .post("/v2/payments/membership/re-sub/card")
      .set({
        contactid: CONTACT_ID_NONUS_USER,
        partnerid: PARTNER_ID_CS
      })
      .send({
        paymentReference: "APEXX"
      });
    expect(response.status).toBe(BAD_REQUEST);
    expect(response.body.error.code).toBe(UNSUPPORTED_CARD_PAYMENT);
    expect(countryISODDBSpy).toBeCalledWith(expect.anything(), "AL");
  });

  test("Should initiate apexx payment (HPP) and create proper transaction records", async () => {
    const createTxnRecordExpectedInput = {
      amount: RECURRING_FEE_VIP_T3,
      currencyCode: "USD",
      transactionType: "RE_SUBSCRIPTION",
      transactionStatus: "Pending",
      reference: mockUUID,
      transactionId: mockUUID,
      contactId: CONTACT_ID_NONUS_USER,
      paymentMethod: "CREDITCARD",
      paymentProcessorId: "224c75bf-8332-ec11-b6e6-002248418149",
      paymentProcessor: "Apexx",
      tokenId: "12fc6a63-ce43-424a-8863-3acff538d8d1",
      planId: "823f2518-7a3d-e811-a8a8-00224801a0fe"
    };
    UserModel.getById
      .mockReturnValueOnce(Promise.resolve(nonUsUserDetails))
      .mockReturnValueOnce(Promise.resolve(nonUsUserDetails));
    jest.spyOn(DDB, "getCountryByISO2").mockResolvedValueOnce(countryDetails);
    const paymentItemDDBSpy = jest
      .spyOn(DDB, "createPaymentItem")
      .mockReturnValueOnce(Promise.resolve({}));
    jest.spyOn(DDB, "createCardToken").mockReturnValueOnce(Promise.resolve({}));
    jest
      .spyOn(CRM, "createPaymentTokenRecord")
      .mockReturnValueOnce(Promise.resolve({}));
    const apexxModelSpy = jest
      .spyOn(ApexxModel, "initiateHPP")
      .mockResolvedValueOnce({});
    jest
      .spyOn(CRM, "getPaymentProcessors")
      .mockReturnValueOnce(Promise.resolve(apexxPaymentProcessor));
    const sqsSpy = jest
      .spyOn(SQS, "sendMessageCRMCreateProcessorTransaction")
      .mockResolvedValueOnce({});
    jest
      .spyOn(DDB, "getUserSubscription")
      .mockReturnValueOnce(Promise.resolve(nonUsUserSubscription));
    jest
      .spyOn(DDB, "getPlanById")
      .mockReturnValueOnce(Promise.resolve(vipT3PlanDetails));

    const response = await request(server)
      .post("/v2/payments/membership/re-sub/card")
      .set({
        contactid: CONTACT_ID_NONUS_USER,
        partnerid: PARTNER_ID_CS
      })
      .send({
        paymentReference: "APEXX"
      });
    expect(response.status).toBe(SUCCESS);

    expect(paymentItemDDBSpy).toBeCalledWith(expect.anything(), {
      ...createTxnRecordExpectedInput
    });

    expect(apexxModelSpy).toBeCalledWith(expect.anything(), {
      paymentType: "RE_SUBSCRIPTION",
      amount: RECURRING_FEE_VIP_T3,
      currency: "USD",
      reference: mockUUID,
      transactionId: mockUUID,
      callbackUrl: `${variables.apexxUrls.membershipCallbackResub}?id=${mockUUID}`,
      returnUrl: `${variables.apexxUrls.membershipReturnResub}?id=${mockUUID}`,
      recurring: "first",
      userData: {
        id: CONTACT_ID_NONUS_USER,
        firstName: "RFT",
        lastName: "MCCY",
        dob: "1999-08-19",
        postCode: "7878",
        email: "rft-test@mailinator.com",
        city: "London",
        country: "GB",
        address: "X street 11/A, y villa"
      },
      dmParameters: expect.anything(),
      ipAddress: expect.anything()
    });

    expect(sqsSpy).toBeCalledWith(expect.anything(), {
      ...createTxnRecordExpectedInput
    });
  });
});
