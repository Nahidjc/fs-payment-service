"use strict";

const {
  errorResponseHandler,
  statusCodes,
  validate: auHelpersValidate,
  stripeCodes
} = require("au-helpers");
const validatorJs = require("validatorjs");
const moment = require("moment");
const uuid = require("uuid/v4");
const variables = require("../variables");
const {
  diffMinutes,
  paymentDraftValidationRules,
  paymentValidationRules,
  getFormattedUserData,
  getAccountTypeName
} = require("../helpers");
const crmModel = require("../models/CRM");
const { debitRecurring, debit } = require("../models/Transaction");
const recurringModel = require("../models/Recurring");
const subscriptionModel = require("../models/Subscription");
const apexxModel = require("../models/Apexx");
const SQS = require("../models/SQS");
const DDB = require("../models/DDB");
const { getById } = require("../models/User");
const accountModel = require("../models/Account");
const { getVirtualCardCreateReturnAndCallbackUrl, shippingListMapper  } = require("../helpers");
const { membershipPayment: membershipPaymentByStripe, createVirtualCardPayment } = require("../utilities/stripePaymentProcessors");
const {
  getCorporateDetails
} = require("../utilities/corprateWallet");

const validate = (data, rules) => {
  const validation = new validatorJs(data, rules);

  if (validation.fails()) {
    throw {
      status: 400,
      message: `Invalid Parameter(s): ${Object.keys(
        validation.errors.all()
      ).join(", ")}`,
      data: validation.errors.all()
    };
  }

  return validation.passes();
};

exports.createPayment = async ctx => {
  const contactId = ctx.req.headers.contactid;
  const partnerId = ctx.req.headers.partnerid;
  const {
    planId,
    paymentReference = variables.paymentProcessor.APEXX,
    paymentType,
    // baseUrl,
    returnUrl,
    accountNo,
    accountCurrency,
    debitAmount,
    tokenId,
    paymentChannel,
    upgradePlanId,
    productRef,
    cardDesign,
    shipping,
    skipUpgrade,
    skipCardPurchase,
    saveCard = true
    // recurringSequence
  } = ctx.request.body;

  const rules = {
    contactId: "required|regex:/^[a-zA-Z0-9-]{36}$/",
    partnerId: "required|regex:/^[a-zA-Z0-9-]{36}$/",
    planId: "required|regex:/^[a-zA-Z0-9-]{36}$/",
    // paymentReference: "required",
    paymentType: "required",
    accountNo: "required_if:accountNo,",
    accountCurrency: "required_if:accountCurrency,",
    debitAmount: "required_if:debitAmount,",
    upgradePlanId: "required_if:upgradePlanId,|regex:/^[a-zA-Z0-9-]{36}$/",
    productRef: "required_if:productRef,",
    cardDesign: "required_if:cardDesign,",
    shipping: "required_if:shipping,"
  };

  try {
    validate(
      {
        contactId,
        partnerId,
        planId,
        // paymentReference,
        paymentType,
        accountNo,
        accountCurrency,
        debitAmount,
        upgradePlanId,
        productRef,
        cardDesign,
        shipping
      },
      rules
    );

    if (
      paymentType === variables.paymentTypes.SUBSCRIPTION_UPGRADE &&
      (skipUpgrade || skipCardPurchase)
    ) {
      return skipProcess(ctx);
    }

    const planDetails = await DDB.getPlanById(ctx.appCtx, planId);

    const userDetails = await getById(ctx.appCtx, contactId);
    let upgradePlanDetails = {};
    if (
      paymentType === variables.paymentTypes.SUBSCRIPTION_UPGRADE &&
      upgradePlanId
    ) {
      upgradePlanDetails = await DDB.getPlanById(ctx.appCtx, upgradePlanId);
    }
    await customValidation({
      appCtx: ctx.appCtx,
      contactId,
      partnerId,
      paymentType,
      upgradePlanId,
      productRef,
      cardDesign,
      planDetails,
      upgradePlanDetails,
      preferredCardCurrency: userDetails.preferredCardCurrency
    });

    let quoteResponse;
    switch (paymentReference) {
      case "EWALLET":
        quoteResponse = await createWalletPayment({
          appCtx: ctx.appCtx,
          planDetails,
          contactId,
          paymentType,
          accountNo,
          accountCurrency,
          debitAmount
        });
        break;
      case "CORPORATE_WALLET":
        await payThroughCorpWallet(ctx.appCtx, {
          partnerId,
          planDetails,
          planId,
          contactId,
          productRef,
          cardDesign,
          shipping,
          paymentType,
          userDetails
        });
        break;
      case "APEXX":
      default:
        quoteResponse = await createApexxPayment({
          appCtx: ctx.appCtx,
          planDetails,
          contactId,
          partnerId,
          paymentType,
          paymentChannel,
          returnUrl,
          tokenId,
          userDetails,
          upgradePlanDetails,
          productRef,
          cardDesign,
          shipping,
          saveCard,
          ipAddress: ctx.appCtx.ip
        });
    }

    ctx.response.ok(
      quoteResponse,
      "Your payment request accepted. please wait for confirmation."
    );
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};

const payThroughCorpWallet = async (
  appCtx,
  {
    partnerId,
    planDetails,
    planId,
    contactId,
    productRef,
    cardDesign,
    shipping,
    paymentType,
    userDetails
  }
) => {
  const { corporateAccountId, corporateContactId, configuration } =
    await getCorporateDetails(appCtx, partnerId);
  if (configuration.services && !configuration.services.subsPaymentCorpWallet) {
    throw Object.assign(new Error(), {
      status: statusCodes.BAD_REQUEST,
      error: {
        code: 40015
      }
    });
  }
  const corporateWallet = await accountModel.getCorpWalletDetails(
    appCtx,
    corporateAccountId,
    partnerId,
    corporateContactId
  );
  const { totalAmount } = await calculateAmount(appCtx, {
    paymentType,
    productRef,
    cardDesign,
    shipping,
    planDetails,
    preferredCardCurrency: userDetails.preferredCardCurrency
  });
  const reference = `Subscription-by-CorpWallet-${corporateAccountId}`;
  const request = {
    accountNo: corporateWallet.accountNo,
    currencyCode: corporateWallet.currencyCode,
    amount: totalAmount,
    adjustType: "debit",
    reference
  };
  if (corporateWallet.currentBalance < totalAmount) {
    throw Object.assign(new Error(), {
      status: statusCodes.BAD_REQUEST,
      error: {
        code: 40049
      }
    });
  }
  const debitResponse = await debit(appCtx, request);
  await SQS.sendMessageBankTransferRequest(appCtx, {
    senderAccountId: corporateAccountId,
    amount: totalAmount,
    reason: reference,
    reference,
    transactionId: debitResponse.itemId,
    bankTransferType: variables.bankTransferRequestType.Payment,
    bankTransferRequestStatus: variables.bankTransferRequestStatus.Processed,
    transactionDescription: `${corporateWallet.currencyCode} ${getAccountTypeName(
      variables.accountTypes.eWallet
    )} debited`
  });
  const subscriptionRequest = {
    planId,
    contactId,
    paymentMethod: String(variables.subscriptionPaymentMethods.corporatewallet).toLowerCase(),
    paymentAccountMaskedPan: corporateWallet.maskedPAN,
    productRef,
    cardDesign,
    shipping
  };
  await subscriptionModel.create(appCtx, subscriptionRequest);
};

const skipProcess = async ctx => {
  const contactId = ctx.req.headers.contactid;
  const { skipUpgrade, skipCardPurchase } = ctx.request.body;
  await subscriptionModel.update(ctx.appCtx, {
    contactId,
    skipUpgrade,
    skipCardPurchase
  });

  ctx.response.ok({ skipUpgrade, skipCardPurchase }, "Skip process complete.");
};

const customValidation = async request => {
  const {
    appCtx,
    planDetails,
    contactId,
    partnerId,
    paymentType,
    upgradePlanId,
    upgradePlanDetails,
    productRef,
    cardDesign,
    preferredCardCurrency
  } = request;

  if (
    paymentType === variables.paymentTypes.SUBSCRIPTION &&
    planDetails.membershipId !== partnerId
  ) {
    throw {
      status: statusCodes.BAD_REQUEST,
      error: {
        code: 40013
      }
    };
  }

  let subscriptionDetails = {};
  if (paymentType === variables.paymentTypes.SUBSCRIPTION_UPGRADE) {
    if (!upgradePlanId && !productRef && !cardDesign) {
      throw {
        status: statusCodes.BAD_REQUEST,
        error: {
          code: 40011
        }
      };
    }

    subscriptionDetails = await subscriptionModel.getContactSubscription(
      appCtx,
      contactId
    );

    if (subscriptionDetails.skipUpgrade) {
      throw {
        status: statusCodes.FORBIDDEN,
        error: {
          code: 40302
        }
      };
    }

    if (subscriptionDetails.planId !== planDetails.id) {
      throw {
        status: statusCodes.BAD_REQUEST,
        error: {
          code: 40012
        }
      };
    }

    if (upgradePlanId) {
      // TODO what if user subscription is not active
      if (
        planDetails.id === upgradePlanId &&
        subscriptionDetails.statusText === "Active"
      ) {
        throw {
          status: statusCodes.BAD_REQUEST,
          error: {
            code: 40905
          }
        };
      }

      if (upgradePlanDetails.membershipId !== partnerId) {
        throw {
          status: statusCodes.BAD_REQUEST,
          error: {
            code: 40014
          }
        };
      }

      if (upgradePlanDetails.price < planDetails.price) {
        throw {
          status: statusCodes.BAD_REQUEST,
          message: "Requested upgradePlanId is invalid.",
          error: {
            code: 40001
          }
        };
      }
    }
  }

  if (productRef && cardDesign) {
    if (subscriptionDetails.skipCardPurchase) {
      throw {
        status: statusCodes.FORBIDDEN,
        error: {
          code: 40303
        }
      };
    }

    if (!preferredCardCurrency) {
      throw {
        status: statusCodes.BAD_REQUEST,
        error: {
          code: 40010
        }
      };
    }

    const cardConfigList =
      paymentType === variables.paymentTypes.SUBSCRIPTION_UPGRADE &&
      upgradePlanId
        ? upgradePlanDetails.currencies.card.config[preferredCardCurrency].list
        : planDetails.currencies.card.config[preferredCardCurrency].list;
    const productRefCardDesign = cardConfigList.filter(
      element =>
        element.productRef === productRef && element.cardDesign === cardDesign
    );
    if (!productRefCardDesign.length) {
      throw {
        status: statusCodes.NOT_FOUND,
        error: {
          code: 40403
        }
      };
    }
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
    upgradePlanDetails,
    productRef,
    cardDesign,
    shipping,
    discountCodeDetails = {},
    paymentReference,
    origin,
    dmParameters,
    ipAddress
  } = request;

  const paymentProcessorTransactionType = getPaymentProcessorType(paymentType);
  const paymentProcessor = await crmModel.getPaymentProcessors(
    appCtx,
    partnerId,
    paymentProcessorTransactionType,
    paymentChannel,
    paymentReference
  );

  const transactionId = uuid();
  const tokenId = uuid();

  // calculate total amount
  const { totalAmount } = await calculateAmount(appCtx, {
    paymentType,
    upgradePlanDetails,
    productRef,
    cardDesign,
    shipping,
    planDetails,
    preferredCardCurrency: userDetails.preferredCardCurrency,
    discountCodeDetails
  });

  if (
    paymentType === variables.paymentTypes.SUBSCRIPTION &&
    Number(totalAmount) === 0
  ) {
    return subscriptionModel.create(appCtx, {
      planId: planDetails.id,
      contactId,
      productRef,
      cardDesign,
      discountCodeId: discountCodeDetails.discountCodeId,
      paymentMethod: String(variables.subscriptionPaymentMethods.discountcode).toLowerCase()
    });
  }

  if(paymentType === variables.paymentTypes.SUBSCRIPTION){
    await DDB.checkCountryApexxPaymentEnabled(appCtx, userDetails.countryCode);
  }

  SQS.sendMessageProcessTxMonitoringRequest(appCtx, {
    contactId,
    reference:transactionId,
    amount: totalAmount,
    paymentId: transactionId,
    planId: planDetails.id,
    paymentType: variables.paymentProcessorTransactionTypes[paymentType],
    partnerId
  });
  // create payment item in ddb
  let createTransactionInputs = {
    amount: totalAmount,
    currencyCode: planDetails.currencyISO,
    transactionType: paymentType,
    transactionStatus: variables.processorTransactionStatus.PENDING,
    reference:transactionId,
    transactionId,
    contactId,
    paymentProcessorId: paymentProcessor.paymentProcessorId,
    paymentProcessor: paymentProcessor.paymentProcessor,
    discountCodeId: discountCodeDetails.discountCodeId,
    planId: planDetails.id,
    origin,
    paymentMethod: variables.paymentMethods.CREDITCARD,
    productRef,
    cardDesign,
    shipping
  };

  if (paymentType === variables.paymentTypes.SUBSCRIPTION) {
    createTransactionInputs = {
      ...createTransactionInputs,
      tokenId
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
  }

  await DDB.createPaymentItem(appCtx, createTransactionInputs);

  const paymentRequest = {
    amount: totalAmount,
    currency: planDetails.currencyISO,
    reference:transactionId,
    paymentType: variables.paymentProcessorTransactionTypes[paymentType],
    callbackUrl: `${variables.apexxUrls.membershipCallback}?id=${transactionId}`,
    returnUrl: `${variables.apexxUrls.membershipReturn}?id=${transactionId}`,
    userData: getFormattedUserData(userDetails),
    dmParameters,
    ipAddress
  };
  const paymentResponse = await apexxModel
    .initiateHPP(appCtx, paymentRequest)
    .catch(async error => {
      processCardPaymentException(appCtx, {
        contactId,
        transactionId,
        createTransactionInputs,
        paymentType,
        failureReason: `processor HPP initiate failed`
      });
      throw error;
    });

  // send message to create record in crm
  SQS.sendMessageCRMCreateProcessorTransaction(appCtx, {
    ...createTransactionInputs,
    transactionType: variables.paymentProcessorTransactionTypes[paymentType]
  });

  return { frameUrl: paymentResponse.url, transactionId };
};
const calculateAmount = async (
  appCtx,
  {
    paymentType,
    upgradePlanDetails,
    productRef,
    cardDesign,
    shipping,
    planDetails,
    preferredCardCurrency,
    discountCodeDetails = {}
  }
) => {
  const response = {
    totalAmount: 0,
    cardAmount: 0,
    shippingAmount: 0
  };

  if (
    paymentType === variables.paymentTypes.SUBSCRIPTION_UPGRADE &&
    upgradePlanDetails.id
  ) {
    const { upgradeCalculationMethod } = await DDB.getPartnerById(
      appCtx,
      upgradePlanDetails.membershipId
    );

    if (String(upgradeCalculationMethod).toUpperCase() === "DELTA") {
      response.totalAmount += upgradePlanDetails.price - planDetails.price;
    } else {
      response.totalAmount += upgradePlanDetails.price;
    }

    planDetails = upgradePlanDetails;
  } else {
    response.totalAmount +=
      paymentType === variables.paymentTypes.SUBSCRIPTION_RECURRING
        ? planDetails.recurringFee
        : planDetails.price;
  }

  response.totalAmount = getTotalAmount({
    paymentType,
    totalAmount: response.totalAmount,
    discountCodeDetails,
    planDetails
  });

  if (shipping) {
    const shippingList = await DDB.getShippingList(
      appCtx,
      planDetails.membershipId,
      planDetails.code
    );
    const list = shippingListMapper(shippingList, planDetails.code);
    const { cost = 0 } = list.find(element => element.provider === shipping);
    response.totalAmount += cost;
    response.shippingAmount = cost;
  }

  if (productRef && cardDesign) {
    const cardDetails =
      Object.keys(planDetails.currencies.card.config).length &&
      planDetails.currencies.card.config[preferredCardCurrency]
        ? planDetails.currencies.card.config[preferredCardCurrency].list
        : [];
    const [result = { cost: 0 }] = cardDetails.filter(
      card => card.productRef === productRef && card.cardDesign === cardDesign
    );

    response.totalAmount += result.cost;
    response.cardAmount = result.cost;
  }

  if (paymentType === variables.paymentTypes.CREATE_CARD) {
    response.totalAmount = response.cardAmount + response.shippingAmount;
  }

  return response;
};

const createStripePayment = async (
  appCtx,
  {
    contactId,
    partnerId,
    token,
    paymentType,
    paymentChannel,
    upgradePlanDetails,
    productRef,
    cardDesign,
    shipping,
    planDetails,
    userDetails,
    saveCard,
    discountCodeDetails
  }
) => {
  const { totalAmount } = await calculateAmount(appCtx, {
    paymentType,
    upgradePlanDetails,
    productRef,
    cardDesign,
    shipping,
    planDetails,
    preferredCardCurrency: userDetails.preferredCardCurrency,
    discountCodeDetails
  });

  if (
    paymentType === variables.paymentTypes.SUBSCRIPTION &&
    Number(totalAmount) === 0
  ) {
    return subscriptionModel.create(appCtx, {
      planId: planDetails.id,
      contactId,
      productRef,
      cardDesign,
      discountCodeId: discountCodeDetails.discountCodeId,
      paymentMethod: String(
        variables.subscriptionPaymentMethods.discountcode
      ).toLowerCase()
    });
  }
  return membershipPaymentByStripe(appCtx, {
    contactId,
    partnerId,
    token,
    userDetails,
    planDetails,
    paymentChannel,
    amount: totalAmount,
    transactionId: uuid(),
    saveCard,
    discountCodeDetails,
    productRef,
    cardDesign,
    shipping
  });
};

const createWalletPayment = async request => {
  const {
    appCtx,
    planDetails,
    accountNo,
    accountCurrency,
    debitAmount,
    contactId,
    paymentType
  } = request;

  const debitResponse = await debitRecurring(appCtx, {
    contactId,
    accountNo,
    currencyCode: accountCurrency,
    amount: debitAmount,
    reference: variables.eWalletRecurringReference
  });

  const updateRequest = {
    contactId,
    status: "ACTIVE",
    lastBillingDate: moment().format("YYYY-MM-DD")
  };
  const updateResponse = await subscriptionModel.updateMembershipSubscription(
    appCtx,
    updateRequest
  );

  const period = recurringModel.getPeriod(
    variables.recurringSequence.RECURRING,
    {
      planFrequency: planDetails.frequency,
      planCycle: planDetails.cycle
    }
  );
  const historyRequest = {
    subscriptionId: updateResponse.id,
    paymentDate: recurringModel.nowInUtc(),
    period,
    planName: planDetails.name,
    paymentMethod: "eWallet",
    paymentAccount: accountNo,
    total: debitAmount,
    contactId
  };
  if (variables.subscriptionEvents[paymentType]) {
    historyRequest.event = variables.subscriptionEvents[paymentType];
  }
  await subscriptionModel.storeSubscriptionHistory(appCtx, historyRequest);

  return {
    status: debitResponse.ActionCode === "000" ? "success" : "failed"
  };
};

exports.createPaymentDraft = async ctx => {
  const contactId = ctx.req.headers.contactid;
  const partnerId = ctx.req.headers.partnerid;
  const {
    paymentReference,
    toCurrency,
    fromCurrency,
    amount,
    planId,
    upgradePlanId,
    productRef,
    cardDesign,
    shipping,
    preferredCardCurrency
  } = ctx.request.body;
  const rules = {
    contactId: "required|regex:/^[a-zA-Z0-9-]{36}$/",
    partnerId: "required|regex:/^[a-zA-Z0-9-]{36}$/",
    paymentReference: "required_if:paymentReference,",
    toCurrency: "required_if:toCurrency,",
    fromCurrency: "required_if:fromCurrency,",
    amount: "required_if:amount,",
    planId: "required_if:planId,",
    upgradePlanId: "required_if:upgradePlanId,",
    productRef: "required_if:productRef,",
    cardDesign: "required_if:cardDesign,",
    shipping: "required_if:shipping,",
    preferredCardCurrency: "required_if:preferredCardCurrency,"
  };
  try {
    validate(
      {
        contactId,
        partnerId,
        paymentReference,
        toCurrency,
        fromCurrency,
        amount,
        planId,
        upgradePlanId,
        productRef,
        cardDesign,
        shipping,
        preferredCardCurrency
      },
      rules
    );

    let draftResponse = {};
    switch (paymentReference) {
      case "EWALLET":
        const fiatRate = await crmModel.getFxRate(ctx.appCtx, {
          from: fromCurrency,
          to: toCurrency
        });
        draftResponse = {
          rate: fiatRate.baseRate,
          convertedAmount: fiatRate.baseRate * amount
        };
        break;
      case variables.paymentTypes.CREATE_CARD:
      case variables.paymentTypes.SUBSCRIPTION:
      case variables.paymentTypes.SUBSCRIPTION_UPGRADE:
      default:
        const planDetails = await DDB.getPlanById(ctx.appCtx, planId);
        let upgradePlanDetails = {};
        if (
          paymentReference === variables.paymentTypes.SUBSCRIPTION_UPGRADE &&
          upgradePlanId
        ) {
          upgradePlanDetails = await DDB.getPlanById(ctx.appCtx, upgradePlanId);
        }
        const { totalAmount, cardAmount, shippingAmount } =
          await calculateAmount(ctx.appCtx, {
            paymentType: paymentReference,
            upgradePlanDetails,
            productRef,
            cardDesign,
            shipping,
            planDetails,
            preferredCardCurrency
          });
        draftResponse = {
          rate: 1,
          convertedAmount: totalAmount,
          currencyISO:
            upgradePlanDetails.currencyISO || planDetails.currencyISO,
          totalAmount,
          cardAmount,
          shippingAmount
        };
        break;
    }
    ctx.response.ok(draftResponse, "Payment draft created");
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};

exports.getPaymentDetails = async ctx => {
  const paymentId = ctx.params.paymentId;
  try {
    let transactionDetails = await DDB.getPaymentItemByPaymentId(
      ctx.appCtx,
      paymentId
    );

    if (!transactionDetails.transactionId) {
      transactionDetails = await crmModel.getPaymentTransactionRecord(
        ctx.appCtx,
        paymentId
      );
    }

    ctx.response.ok(transactionDetails, "Payment transaction details");
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};

exports.paymentConfirm = async ctx => {
  const {
    contactid: contactId,
    partnerid: partnerId
  } = ctx.req.headers;
  const { transactionId, sessionId = null } = ctx.request.body;

  try {
    let isPaymentConfirmed = false;
    let transactionStatus = variables.processorTransactionStatus.PENDING;
    const transactionDetails = await DDB.getPaymentItem(ctx.appCtx, {
      contactId,
      paymentId: transactionId
    });
    transactionStatus = transactionDetails.transactionStatus;
    const partner = await DDB.getPartnerById(ctx.appCtx, partnerId);
    if (
      String(partner.regulatedEntity).toUpperCase() === variables.regulatedEntity.COINX
    ) {
      if (
        transactionDetails.isConfirmed &&
        transactionDetails.transactionStatus ===
          variables.processorTransactionStatus.COMPLETE
      ) {
        isPaymentConfirmed = true;
      }
    } else {
      if (transactionDetails.isConfirmed) {
        isPaymentConfirmed = transactionDetails.isConfirmed;
      } else {
        if (
          diffMinutes(new Date(transactionDetails.createdAt), new Date()) >
          variables.confirmationThreshold
        ) {
          throw {
            status: 400,
            message: "We are sorry, payment request is expired.",
            title: "we are sorry, payment request is expired."
          };
        }

        if (transactionDetails.contactId !== contactId) {
          throw {
            status: 400,
            message: "Requested transaction doesn't match with your account."
          };
        }

        if (
          transactionDetails.transactionStatus ===
          variables.processorTransactionStatus.COMPLETE
        ) {
          isPaymentConfirmed = true;
        } else {
          let paymentData = {};

          paymentData = await apexxModel.getPayment(
            ctx.appCtx,
            transactionDetails.externalTransactionId,
            variables.paymentProcessorTransactionTypes[
              transactionDetails.transactionType
            ]
          );
          transactionStatus = paymentData.status;
          switch (paymentData.status) {
            case variables.apexxStatus.CAPTURED:
              isPaymentConfirmed = true;
              transactionStatus = variables.processorTransactionStatus.COMPLETE;
              break;
            case variables.apexxStatus.FAILED:
            case variables.apexxStatus.CANCELLED:
            case variables.apexxStatus.DECLINED:
              transactionStatus = variables.apexxStatus.FAILED;
              await DDB.updatePaymentItem(
                ctx.appCtx,
                { contactId, paymentId: transactionId },
                {
                  transactionStatus: variables.apexxStatus.FAILED,
                  isConfirmed: false
                }
              );
              SQS.sendMessageCRMUpdateProcessorTransaction(ctx.appCtx, {
                transactionId,
                transactionStatus: variables.apexxStatus.FAILED
              });
              isPaymentConfirmed = false;
              break;
          }
        }
      }
    }

    let message = `Your payment is ${
      isPaymentConfirmed
        ? `confirmed`
        : `cancelled / not yet confirmed. Please contact with support`
    }`;
    switch (transactionStatus) {
      case variables.processorTransactionStatus.PENDING:
        message = "Please wait, we are processing your payment";
        break;
      case variables.processorTransactionStatus.COMPLETE:
      case variables.apexxStatus.CAPTURED:
        message = "Your payment is successful";
        transactionStatus = variables.processorTransactionStatus.COMPLETE;
        break;
      case variables.processorTransactionStatus.HOLD:
        message =
          "Your payment is pending, please wait for some time or contact with support";
        break;
      case variables.processorTransactionStatus.FAILED:
      case variables.processorTransactionStatus.EXCEPTION:
        message = "We are sorry, payment is not processed successfully";
        if (
          String(partner.regulatedEntity).toUpperCase() ===
            variables.regulatedEntity.COINX &&
          transactionDetails.failureCode
        ) {
          const [failureCode, reason] =
            transactionDetails.failureCode.split(";");
          message = stripeCodes[reason] || stripeCodes[failureCode] || message;
        }
        break;
      default:
        break;
    }

    ctx.response.ok({ isPaymentConfirmed, transactionStatus }, message);
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};

exports.shippingList = async ctx => {
  try {
    const partnerId = ctx.req.headers.partnerid;
    const planCode = ctx.query.planCode;
    validate(
      {
        partnerId
      },
      {
        partnerId: "required|regex:/^[a-zA-Z0-9-]{36}$/"
      }
    );
    const shippingList = await DDB.getShippingList(
      ctx.appCtx,
      partnerId,
      planCode
    );
    const response = shippingListMapper(shippingList, planCode);

    ctx.response.ok(response, "Shipping list get successfully");
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};

exports.createPaymentDraftV2 = async ctx => {
  try {
    const { contactid: contactId, partnerid: partnerId } = ctx.req.headers;
    const {
      paymentReference,
      toCurrency,
      fromCurrency,
      amount,
      planId,
      upgradePlanId,
      productRef,
      cardDesign,
      shipping,
      preferredCardCurrency,
      discountCode
    } = ctx.request.body;
    validate(
      {
        contactId,
        partnerId,
        paymentReference,
        toCurrency,
        fromCurrency,
        amount,
        planId,
        upgradePlanId,
        productRef,
        cardDesign,
        shipping,
        preferredCardCurrency
      },
      paymentDraftValidationRules
    );

    let draftResponse = {};
    switch (paymentReference) {
      case "EWALLET":
        const fiatRate = await crmModel.getFxRate(ctx.appCtx, {
          to: toCurrency,
          from: fromCurrency
        });
        draftResponse = {
          convertedAmount: fiatRate.baseRate * amount,
          rate: fiatRate.baseRate
        };
        break;
      case variables.paymentTypes.CREATE_CARD:
      case variables.paymentTypes.SUBSCRIPTION:
      case variables.paymentTypes.SUBSCRIPTION_RECURRING:
      default:
        const planDetails = await DDB.getPlanById(ctx.appCtx, planId);
        let upgradePlanDetails = {};
        if (
          upgradePlanId &&
          paymentReference === variables.paymentTypes.SUBSCRIPTION_UPGRADE
        ) {
          upgradePlanDetails = await DDB.getPlanById(ctx.appCtx, upgradePlanId);
        }
        draftResponse = await createDraft(ctx.appCtx, {
          contactId,
          partnerId,
          paymentReference,
          discountCode,
          planId,
          planDetails,
          upgradePlanId,
          upgradePlanDetails,
          productRef,
          cardDesign,
          shipping,
          preferredCardCurrency
        });
        break;
    }
    if (
      paymentReference === variables.paymentTypes.SUBSCRIPTION_RECURRING &&
      draftResponse.totalAmount &&
      draftResponse.discountedAmount
    ) {
      throw Object.assign(new Error(), {
        status: statusCodes.BAD_REQUEST,
        error: {
          code: 40036
        }
      });
    }
    ctx.response.ok(draftResponse, "Payment draft created");
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};

exports.createPaymentV2 = async ctx => {
  const {
    planId,
    upgradePlanId,
    paymentReference = variables.paymentProcessor.APEXX,
    paymentType,
    returnUrl,
    accountNo,
    accountCurrency,
    debitAmount,
    tokenId,
    paymentChannel,
    productRef,
    cardDesign,
    shipping,
    saveCard = true,
    discountCode,
    additionalVirtualCardRoute,
    virtualCardCurrency,
    token
  } = ctx.request.body;

  try {
    const {
      contactid: contactId,
      partnerid: partnerId,
      "content-type": contentType,
      "user-agent": userAgent,
      "accept-language": acceptLanguage,
      "accept": acceptBrowser
    } = ctx.req.headers;
    const { origin } = ctx.req.headers || ctx.request.body;
    validate(
      {
        contactId,
        partnerId,
        planId,
        paymentType,
        accountNo,
        accountCurrency,
        debitAmount,
        upgradePlanId,
        productRef,
        cardDesign,
        shipping,
        discountCode
      },
      paymentValidationRules
    );
    const dmParameters = {
      contentType,
      userAgent,
      acceptLanguage,
      acceptBrowser
    };

    const userDetails = await getById(ctx.appCtx, contactId);
    const planDetails = await DDB.getPlanById(ctx.appCtx, planId);
    let upgradePlanDetails = {};
    let discountCodeDetails = {};
    if (
      paymentType === variables.paymentTypes.SUBSCRIPTION_UPGRADE &&
      upgradePlanId
    ) {
      upgradePlanDetails = await DDB.getPlanById(ctx.appCtx, upgradePlanId);
    }
    await customValidation({
      appCtx: ctx.appCtx,
      contactId,
      partnerId,
      paymentType,
      productRef,
      cardDesign,
      planDetails,
      upgradePlanDetails,
      preferredCardCurrency: userDetails.preferredCardCurrency
    });
    if (paymentType === variables.paymentTypes.SUBSCRIPTION && discountCode) {
      discountCodeDetails = await subscriptionModel.discountCodeSearch(
        ctx.appCtx,
        { discountCode, planId, contactId, partnerId }
      );
    }

    let quoteResponse;
    switch (paymentReference) {
      case "EWALLET":
        quoteResponse = await createWalletPayment({
          appCtx: ctx.appCtx,
          planDetails,
          contactId,
          paymentType,
          accountNo,
          accountCurrency,
          debitAmount
        });
        break;
      case "STRIPE":
        if (additionalVirtualCardRoute) {
          return createVirtualCardPayment(ctx.appCtx, {
            contactId,
            partnerId,
            token,
            amount: debitAmount,
            currency: accountCurrency,
            transactionId: uuid(),
            transactionType: paymentType,
            virtualCardCurrency,
            paymentChannel,
            userDetails
          });
        }
        quoteResponse = await createStripePayment(ctx.appCtx, {
          contactId,
          partnerId,
          token,
          paymentType,
          paymentChannel,
          upgradePlanDetails,
          productRef,
          cardDesign,
          shipping,
          planDetails,
          userDetails,
          saveCard,
          discountCodeDetails
        });
        break;
      case "APEXX":
      default:
        if (additionalVirtualCardRoute) {
          return directCreateCard({
            appCtx: ctx.appCtx,
            contactId,
            amount: debitAmount,
            currencyCode: accountCurrency,
            virtualCardCurrency,
            saveCard,
            paymentChannel,
            userDetails,
            partnerId,
            origin,
            dmParameters,
            ipAddress: ctx.appCtx.ip
          });
        }
        quoteResponse = await createApexxPayment({
          appCtx: ctx.appCtx,
          contactId,
          partnerId,
          tokenId: tokenId,
          planDetails,
          paymentType,
          paymentChannel,
          returnUrl,
          userDetails,
          productRef,
          cardDesign,
          shipping,
          discountCodeDetails,
          paymentReference,
          origin,
          dmParameters,
          ipAddress: ctx.appCtx.ip
        });
        break;
    }
    return ctx.response.ok(
      quoteResponse,
      "Your payment request accepted. please wait for confirmation."
    );
  } catch (error) {
    if (additionalVirtualCardRoute) {
      throw error;
    }
    return errorResponseHandler(ctx, error);
  }
};

const getPaymentProcessorType = paymentType =>
  paymentType === variables.paymentTypes.SUBSCRIPTION_UPGRADE ||
  paymentType === variables.paymentTypes.CREATE_CARD
    ? variables.paymentProcessorTransactionTypes.SUBSCRIPTION
    : variables.paymentProcessorTransactionTypes[paymentType];

const processCardPaymentException = async (
  appCtx,
  { contactId, transactionId, createTransactionInputs, paymentType, failureReason }
) => {
  await DDB.updatePaymentItem(
    appCtx,
    { contactId, paymentId: transactionId },
    {
      transactionStatus: variables.processorTransactionStatus.EXCEPTION,
      failureReason
    }
  );
  // send message to create record in CRM
  SQS.sendMessageCRMCreateProcessorTransaction(appCtx, {
    ...createTransactionInputs,
    transactionType: variables.paymentProcessorTransactionTypes[paymentType],
    transactionStatus: variables.processorTransactionStatus.EXCEPTION,
    failureReason
  });
};

const getTotalAmount = ({
  paymentType,
  totalAmount,
  discountCodeDetails
}) => {
  if (
    variables.discountCodePaymentTypes.includes(
      String(paymentType).toUpperCase()
    ) &&
    discountCodeDetails.value
  ) {
    totalAmount =
      discountCodeDetails.value > totalAmount
        ? 0
        : totalAmount - discountCodeDetails.value;
  }
  return totalAmount;
};

const getDiscountedAmount = (paymentType, discountCodeDetails, planDetails) => {
  if (
    [
      variables.paymentTypes.SUBSCRIPTION,
      variables.paymentTypes.SUBSCRIPTION_UPGRADE
    ].includes(String(paymentType).toUpperCase()) &&
    discountCodeDetails.value &&
    discountCodeDetails.value > planDetails.price
  ) {
    return planDetails.price;
  } else if (
    String(paymentType).toUpperCase() ===
      variables.paymentTypes.SUBSCRIPTION_RECURRING &&
    discountCodeDetails.value &&
    discountCodeDetails.value > planDetails.recurringFee
  ) {
    return planDetails.recurringFee;
  }
  return discountCodeDetails.value || 0;
};

const directCreateCard = async request => {
  const {
    appCtx,
    amount,
    currencyCode,
    virtualCardCurrency,
    contactId,
    paymentChannel,
    processor = variables.paymentProcessor.APEXX,
    userDetails,
    partnerId,
    origin,
    dmParameters,
    ipAddress
  } = request;
  const paymentProcessor = await crmModel.getPaymentProcessors(
    appCtx,
    partnerId,
    variables.paymentProcessorTransactionTypes.SUBSCRIPTION,
    paymentChannel,
    processor
  );
  if (!paymentProcessor.paymentProcessorId) {
    throw Object.assign(new Error(), {
      status: statusCodes.NOT_FOUND,
      error: {
        code: 40411
      }
    });
  }
  const transactionId = uuid();
  const reference = transactionId;
  const tokenId = uuid();
  const createTransactionInputs = {
    amount: parseFloat(Number(amount).toFixed(2)),
    currencyCode: currencyCode,
    virtualCardCurrency,
    tokenId,
    transactionType: variables.paymentProcessorTransactionTypes.CREATE_VIRTUAL_CARD,
    transactionStatus: variables.processorTransactionStatus.PENDING,
    reference,
    transactionId,
    contactId,
    paymentProcessorId: paymentProcessor.paymentProcessorId,
    paymentProcessor: paymentProcessor.paymentProcessor,
    partnerId,
    origin
  };
  const userData = getFormattedUserData(userDetails);
  await DDB.createPaymentItem(appCtx, createTransactionInputs);
  await DDB.createCardToken(
    appCtx,
    {
      tokenId,
      contactId,
      partnerId,
      paymentProcessorId: paymentProcessor.paymentProcessorId,
      paymentProcessor: paymentProcessor.paymentProcessor,
      defaultCard: false,
      isActive: true
    });
  await crmModel.createPaymentTokenRecord(
    appCtx,
    {
      tokenId,
      contactId,
      paymentProcessorId: paymentProcessor.paymentProcessorId,
    });
  SQS.sendMessageCRMCreateProcessorTransaction(appCtx, createTransactionInputs);
  const { returnUrl, callbackUrl } = getVirtualCardCreateReturnAndCallbackUrl();
  const requestData = {
    amount: parseFloat(Number(amount).toFixed(2)),
    currency: currencyCode,
    reference,
    paymentType: variables.paymentProcessorTransactionTypes.CREATE_VIRTUAL_CARD,
    callbackUrl,
    returnUrl: `${returnUrl}?id=${transactionId}`,
    userData,
    dmParameters,
    ipAddress
  };
  const paymentResponse = await apexxModel
    .initiateHPP(appCtx, requestData)
    .catch(async error => {
      await DDB.updatePaymentItem(
        appCtx,
        { contactId, paymentId: transactionId },
        {
          transactionStatus: variables.processorTransactionStatus.EXCEPTION
        }
      );
      SQS.sendMessageCRMCreateProcessorTransaction(appCtx, {
        ...createTransactionInputs,
        transactionStatus: variables.processorTransactionStatus.EXCEPTION
      });
      throw error;
    });
  return { frameUrl: paymentResponse.url, transactionId, ...{ returnUrl, callbackUrl }  };
};

const createDraft = async (appCtx, request) => {
  const {
    contactId,
    partnerId,
    paymentReference,
    discountCode,
    planId,
    planDetails,
    upgradePlanId,
    upgradePlanDetails,
    productRef,
    cardDesign,
    shipping,
    preferredCardCurrency
  } = request;
  let discountCodeDetails = {};
  const discountCodePlanId =
    paymentReference === variables.paymentTypes.SUBSCRIPTION_UPGRADE
      ? upgradePlanId
      : planId;
  const discountCodePlanDetails =
    paymentReference === variables.paymentTypes.SUBSCRIPTION_UPGRADE
      ? upgradePlanDetails
      : planDetails;
  if (
    discountCode &&
    variables.discountCodePaymentTypes.includes(paymentReference)
  ) {
    discountCodeDetails = await subscriptionModel.discountCodeSearch(
      appCtx,
      {
        discountCode,
        planId: discountCodePlanId,
        contactId,
        partnerId
      }
    );
  }
  const { totalAmount, cardAmount, shippingAmount } =
    await calculateAmount(appCtx, {
      paymentType: paymentReference,
      upgradePlanDetails,
      productRef,
      cardDesign,
      shipping,
      planDetails,
      preferredCardCurrency,
      discountCodeDetails
    });
  return {
    currencyISO:
      upgradePlanDetails.currencyISO || planDetails.currencyISO,
    rate: 1,
    totalAmount,
    cardAmount,
    shippingAmount,
    discountedAmount: getDiscountedAmount(
      paymentReference,
      discountCodeDetails,
      discountCodePlanDetails
    )
  };
};

exports.publicPaymentDraft = async (appCtx, request) =>
  createDraft(appCtx, request);

exports.publicCalculateAmount = async (appCtx, request) =>
  calculateAmount(appCtx, request);

exports.getPaymentProcessorByPartner = async ctx => {
  try {
    const { partnerid: partnerId } = ctx.req.headers;

    auHelpersValidate(
      { partnerId },
      {
        partnerId: `required|uuid-regex-rule`
      }
    );

    const partner = await DDB.getPartnerById(ctx.appCtx, partnerId);
    let paymentProcessor = variables.paymentProcessor.STRIPE;

    if (
      String(partner.regulatedEntity).toUpperCase() ===
      variables.regulatedEntity.COINX
    ) {
      paymentProcessor = variables.paymentProcessor.STRIPE;
    }

    ctx.response.ok({ paymentProcessor }, "Payment processor has been fetched successfully");
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};
