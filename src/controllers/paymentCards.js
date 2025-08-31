"use strict";

const { errorResponseHandler, validate, statusCodes } = require("au-helpers");
const crmModel = require("../models/CRM");
const SQS = require("../models/SQS");
const DDB = require("../models/DDB");
const variables = require("../variables");
const apexxModel = require("../models/Apexx");
const { getById } = require("../models/User");
const { getFormattedUserData } = require("../helpers");
const uuid = require("uuid/v4");
const subscriptionModel = require("../models/Subscription");
const { publicPaymentDraft, publicCalculateAmount } = require("./payments");
const {
  addCard: addCardInStripe,
  membershipUpgrade: membershipUpgradeByStripe,
} = require("../utilities/stripePaymentProcessors");

exports.list = async ctx => {
  const { contactid: contactId } = ctx.request.headers;
  try {
    let response = await DDB.getCardTokens(ctx.appCtx, contactId);
    response = response
      .filter(card => !isExpired(card))
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    ctx.response.ok(response, "Saved Cards Fetched Successfully");
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};
exports.get3dsData = async ctx => {
  const { contactid: contactId } = ctx.request.headers;
  const { paymentId } = ctx.params;
  try {
    let response = await DDB.get3dsData(ctx.appCtx, paymentId, contactId);
    response.returnUrl = variables.apexxUrls.topupReturn + "?id=" + paymentId;
    ctx.response.ok(response, "3ds data Fetched Successfully");
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};

exports.verify3dsData = async ctx => {
  const { contactid: contactId } = ctx.request.headers;
  const { jwt, transactionId: paymentId } = ctx.request.body;
  try {
    let threeDsData = await DDB.get3dsData(ctx.appCtx, paymentId, contactId);

    const verificationResponse = await apexxModel.verify3ds(ctx.appCtx, {
      cardinalToken: jwt,
      threeDsData
    });
    if (verificationResponse.status !== variables.apexxStatus.CAPTURED) {
      throw Object.assign(new Error(), {
        status: statusCodes.BAD_REQUEST,
        error: {
          code: 40058
        }
      });
    }
    ctx.response.ok(
      { status: "success", transactionId: paymentId },
      "3DS authentication Successfully"
    );
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};

exports.privateDetails = async ctx => {
  try {
    const tokenId = ctx.params.id;
    const { contactid: contactId } = ctx.request.headers;

    const response = await DDB.getPaymentProcessorToken(ctx.appCtx, {
      contactId,
      tokenId
    });

    // data not found
    if (!response.tokenId) {
      throw Object.assign(new Error(), {
        status: statusCodes.NOT_FOUND,
        error: {
          code: 40413
        }
      });
    }

    // expiry month and year exceed
    if (isExpired(response)) {
      throw Object.assign(new Error(), {
        status: statusCodes.BAD_REQUEST,
        error: {
          code: 40056
        }
      });
    }

    ctx.response.ok(response, "Saved Card Details Fetched Successfully");
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};

const isExpired = response => {
  const cardDate = new Date(response.expiryYear, response.expiryMonth);
  const currentDate = new Date(
    new Date().getFullYear(),
    new Date().getMonth() + 1
  );

  return cardDate < currentDate;
};

exports.addCard = async ctx => {
  try {
    const {
      contactid: contactId,
      partnerid: partnerId,
      origin
    } = ctx.req.headers;
    const {
      currencyCode,
      paymentType = variables.paymentProcessorTransactionTypes.LOAD,
      paymentChannel = variables.paymentProcessorChannels.CARD,
      paymentProcessor = variables.paymentProcessor.APEXX,
      saveCard = true,
      token
    } = ctx.request.body;
    let successMessage = "New Card Saved Successfully";
    validate(
      {
        contactId,
        partnerId,
        currencyCode,
        paymentType,
        paymentChannel,
        paymentProcessor,
        saveCard,
        token
      },
      {
        contactId:
          "required|regex:/^[A-Z0-9]{8}-([A-Z0-9]{4}-){3}[A-Z0-9]{12}$/i",
        partnerId:
          "required|regex:/^[A-Z0-9]{8}-([A-Z0-9]{4}-){3}[A-Z0-9]{12}$/i",
        currencyCode: "required|regex:/^[A-Z]{3}$/",
        paymentType: `required_if:paymentType,|in:${Object.keys(
          variables.paymentProcessorTransactionTypes
        )}`,
        paymentChannel: `required_if:paymentChannel,|in:${Object.keys(
          variables.paymentProcessorChannels
        )}`,
        paymentProcessor: `required_if:paymentProcessor,|in:${Object.keys(
          variables.paymentProcessor
        )}`,
        saveCard: "required_if:saveCard,|boolean",
        token: "required_if:token,"
      }
    );
    const paymentProcessorObj = await crmModel.getPaymentProcessors(
      ctx.appCtx,
      partnerId,
      variables.paymentProcessorTransactionTypes[paymentType],
      paymentChannel,
      paymentProcessor
    );
    if (!paymentProcessorObj.paymentProcessorId) {
      throw Object.assign(new Error(), {
        status: statusCodes.NOT_FOUND,
        error: {
          code: 40411
        }
      });
    }
    let response = {};
    if (paymentProcessor === variables.paymentProcessor.APEXX) {
      const userDetails = await getById(ctx.appCtx, contactId);
      const paymentProcessorTxnId = uuid(), paymentTokenId = uuid();
      const paymentRequest = {
        amount: variables.apexxCardVerificationAmount,
        currency: currencyCode,
        reference: paymentProcessorTxnId,
        paymentType: variables.paymentProcessorTransactionTypes[paymentType],
        callbackUrl: `${variables.apexxUrls.addCardCallback}`,
        returnUrl: `${variables.apexxUrls.authorizationReturn}?id=${paymentProcessorTxnId}`,
        userData: getFormattedUserData(userDetails),
        ipAddress: ctx.appCtx.ip
      };
      const createTransactionInputs = {
        amount: variables.apexxCardVerificationAmount,
        currencyCode,
        transactionType: variables.paymentProcessorTransactionTypes.ADD_CARD,
        transactionStatus: variables.processorTransactionStatus.PENDING,
        reference: paymentProcessorTxnId,
        transactionId: paymentProcessorTxnId,
        contactId,
        paymentProcessorId: paymentProcessorObj.paymentProcessorId,
        paymentProcessor: paymentProcessorObj.paymentProcessor,
        origin
      };
      await DDB.createPaymentItem(ctx.appCtx, {
        ...createTransactionInputs,
        tokenId: paymentTokenId
      });
      SQS.sendMessageCRMCreateProcessorTransaction(
        ctx.appCtx,
        createTransactionInputs
      );
      const hppResponse = await apexxModel.initiateHPP(
        ctx.appCtx,
        paymentRequest
      );
      response = {
        frameUrl: hppResponse.url
      };
      successMessage = "Successfully received card form url";
    } else if (paymentProcessor === variables.paymentProcessor.STRIPE) {
      response = await addCardInStripe(ctx.appCtx, {
        contactId,
        partnerId,
        token,
        paymentProcessor: paymentProcessorObj,
        saveCard
      });
    }

    ctx.response.ok(response, successMessage);
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};

exports.generateThreeDsToken = async ctx => {
  try {
    const transactionId = uuid();
    const response = await apexxModel.generateCardinalToken(
      ctx.appCtx,
      transactionId
    );
    ctx.response.ok(response, "Cardinal token generated Successfully");
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};

exports.membershipUpgradePayment = async ctx => {
  try {
    const { contactid: contactId, partnerid: partnerId } = ctx.req.headers;
    const { planId, discountCode, productRef, cardDesign, shipping, token } =
      ctx.request.body;
    const rules = {
      planId: `required|regex:${variables.idValidationRegex}`,
      discountCode: "required_if:discountCode,",
      contactId: `required|regex:${variables.idValidationRegex}`,
      partnerId: `required|regex:${variables.idValidationRegex}`,
      productRef: "required_if:productRef,",
      cardDesign: "required_if:cardDesign,",
      shipping: "required_if:shipping,"
    };

    validate(
      {
        planId,
        discountCode,
        productRef,
        cardDesign,
        shipping,
        contactId,
        partnerId
      },
      rules
    );

    if (!variables.membershipUpgradeAllowedPartners.includes(partnerId)) {
      throw Object.assign(new Error(), {
        status: statusCodes.FORBIDDEN,
        error: {
          code: 40302
        }
      });
    }

    const upgradePlanDetails = await DDB.getPlanById(ctx.appCtx, planId);
    if (upgradePlanDetails.membershipId !== partnerId) {
      throw Object.assign(new Error(), {
        status: statusCodes.BAD_REQUEST,
        error: {
          code: 40013
        }
      });
    }

    const userSubscription = await DDB.getUserSubscription(
      ctx.appCtx,
      contactId
    );
    if (!userSubscription.id) {
      throw Object.assign(new Error(), {
        status: statusCodes.NOT_FOUND,
        error: {
          code: 40415
        }
      });
    }
    if (userSubscription.statusText.toLowerCase() !== "active") {
      throw Object.assign(new Error(), {
        status: statusCodes.BAD_REQUEST,
        error: {
          code: 40066
        }
      });
    }
    if (userSubscription.planId === planId) {
      throw Object.assign(new Error(), {
        status: statusCodes.CONFLICT,
        error: {
          code: 40905
        }
      });
    }

    let upgradedSubscription = {}, paymentResponse = {};
    if (discountCode) {
      const discountCodeDetails = await subscriptionModel.discountCodeSearch(
        ctx.appCtx,
        {
          discountCode,
          planId,
          contactId,
          partnerId
        }
      );
      const userDetails = await getById(ctx.appCtx, contactId);
      const planDetails = await DDB.getPlanById(ctx.appCtx, userSubscription.planId);
      const { totalAmount } = await publicCalculateAmount(ctx.appCtx, {
        paymentType: variables.paymentTypes.SUBSCRIPTION_UPGRADE,
        upgradePlanDetails,
        productRef,
        cardDesign,
        shipping,
        planDetails,
        preferredCardCurrency: userDetails.preferredCardCurrency,
        discountCodeDetails
      });
      if (totalAmount === 0) {
        upgradedSubscription =
          await subscriptionModel.upgradeSubscriptionByDiscountCode(
            ctx.appCtx,
            {
              subscriptionId: userSubscription.id,
              discountCode,
              planId,
              shipping,
              contactId,
              partnerId
            }
          );
      } else {
        paymentResponse = await membershipUpgradeByStripe(ctx.appCtx, {
          partnerId,
          contactId,
          userDetails,
          token,
          planDetails: upgradePlanDetails,
          paymentChannel: variables.paymentProcessorChannels.CARD,
          amount: totalAmount,
          transactionId: uuid(),
          discountCodeDetails,
          saveCard: true,
          productRef,
          shipping,
          cardDesign
        });
      }
    }
    ctx.response.ok(
      { ...upgradedSubscription, ...paymentResponse },
      "Membership upgrade request has been accepted successfully"
    );
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};

exports.membershipUpgradePaymentDraft = async ctx => {
  try {
    const { contactid: contactId, partnerid: partnerId } = ctx.request.headers;
    const { upgradePlanId, productRef, cardDesign, shipping, discountCode } =
      ctx.request.body;
    const rules = {
      upgradePlanId: `required|regex:${variables.idValidationRegex}`,
      productRef: "required_if:productRef,",
      cardDesign: "required_if:cardDesign,",
      shipping: "required",
      discountCode: "required_if:discountCode,",
      contactId: `required|regex:${variables.idValidationRegex}`,
      partnerId: `required|regex:${variables.idValidationRegex}`
    };
    validate(
      {
        upgradePlanId,
        productRef,
        cardDesign,
        shipping,
        discountCode,
        contactId,
        partnerId
      },
      rules
    );
    if (!variables.membershipUpgradeAllowedPartners.includes(partnerId)) {
      throw Object.assign(new Error(), {
        status: statusCodes.FORBIDDEN,
        error: {
          code: 40302
        }
      });
    }
    const upgradePlanDetails = await DDB.getPlanById(ctx.appCtx, upgradePlanId);
    if (upgradePlanDetails.membershipId !== partnerId) {
      throw Object.assign(new Error(), {
        status: statusCodes.BAD_REQUEST,
        error: {
          code: 40014
        }
      });
    }
    const userSubscription = await DDB.getUserSubscription(
      ctx.appCtx,
      contactId
    );
    if (userSubscription.statusText.toLowerCase() !== "active") {
      throw Object.assign(new Error(), {
        status: statusCodes.BAD_REQUEST,
        error: {
          code: 40066
        }
      });
    }
    if (userSubscription.planId === upgradePlanId) {
      throw Object.assign(new Error(), {
        status: statusCodes.CONFLICT,
        error: {
          code: 40905
        }
      });
    }
    const currentPlanDetails = await DDB.getPlanById(ctx.appCtx, userSubscription.planId);
    const { preferredCardCurrency } = await getById(ctx.appCtx, contactId);
    const draftResponse = await publicPaymentDraft(ctx.appCtx, {
      contactId,
      partnerId,
      paymentReference: variables.paymentTypes.SUBSCRIPTION_UPGRADE,
      discountCode,
      planDetails: currentPlanDetails,
      upgradePlanId,
      upgradePlanDetails,
      productRef,
      cardDesign,
      shipping,
      preferredCardCurrency
    });
    ctx.response.ok(draftResponse, "Payment draft created");
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};

const createApexxPayment = async request => {
  const {
    appCtx,
    planDetails,
    contactId,
    partnerId,
    paymentType,
    paymentChannel,
    userDetails,
    totalAmount,
    productRef,
    cardDesign,
    shipping,
    discountCodeDetails = {},
    origin,
    dmParameters,
    ipAddress
  } = request;

  const paymentProcessor = await crmModel.getPaymentProcessors(
    appCtx,
    partnerId,
    variables.paymentProcessorTransactionTypes.SUBSCRIPTION,
    paymentChannel,
    variables.paymentProcessor.APEXX
  );
  const transactionId = uuid();
  const tokenId = uuid();

  await DDB.checkCountryApexxPaymentEnabled(appCtx, userDetails.countryCode);
  const createTransactionInputs = {
    amount: totalAmount,
    currencyCode: planDetails.currencyISO,
    transactionType: paymentType,
    transactionStatus: variables.processorTransactionStatus.PENDING,
    reference: transactionId,
    transactionId,
    contactId,
    paymentProcessorId: paymentProcessor.paymentProcessorId,
    paymentProcessor: paymentProcessor.paymentProcessor,
    discountCodeId: discountCodeDetails.discountCodeId,
    planId: planDetails.id,
    paymentMethod: variables.paymentMethods.CREDITCARD,
    productRef,
    cardDesign,
    shipping,
    tokenId,
    origin
  };

  await DDB.createCardToken(appCtx, {
    tokenId,
    contactId,
    partnerId,
    paymentProcessorId: paymentProcessor.paymentProcessorId,
    paymentProcessor: paymentProcessor.paymentProcessor,
    defaultCard: false,
    isActive: true
  });

  await crmModel.createPaymentTokenRecord(appCtx, {
    tokenId,
    contactId,
    paymentProcessorId: paymentProcessor.paymentProcessorId
  });

  await DDB.createPaymentItem(appCtx, createTransactionInputs);

  const paymentRequest = {
    amount: totalAmount,
    currency: planDetails.currencyISO,
    reference: transactionId,
    paymentType: variables.paymentProcessorTransactionTypes[paymentType],
    callbackUrl: `${variables.apexxUrls.membershipUpgradeCallback}?id=${transactionId}`,
    returnUrl: `${variables.apexxUrls.membershipUpgradeReturn}?id=${transactionId}`,
    userData: getFormattedUserData(userDetails),
    dmParameters,
    ipAddress
  };
  const paymentResponse = await apexxModel
    .initiateHPP(appCtx, paymentRequest)
    .catch(async error => {
      const failureReason = `processor HPP initiate failed`;
      await DDB.updatePaymentItem(
        appCtx,
        { contactId, paymentId: transactionId },
        {
          transactionStatus: variables.processorTransactionStatus.EXCEPTION,
          failureReason
        }
      );
      SQS.sendMessageCRMCreateProcessorTransaction(appCtx, {
        ...createTransactionInputs,
        transactionType: variables.paymentProcessorTransactionTypes[paymentType],
        transactionStatus: variables.processorTransactionStatus.EXCEPTION,
        failureReason
      });
      throw error;
    });
  await SQS.sendMessageCRMCreateProcessorTransaction(appCtx, {
    ...createTransactionInputs,
    transactionType: variables.paymentProcessorTransactionTypes[paymentType]
  });
  return { frameUrl: paymentResponse.url, transactionId };
};
