"use strict";

const variables = require("../variables");
const uuid = require("uuid/v4");
const { statusCodes, stripeCodes } = require("au-helpers");
const Stripe = require("../models/Stripe");
const DDB = require("../models/DDB");
const CRM = require("../models/CRM");
const SQS = require("../models/SQS");
const UserModel = require("../models/User");
const { accountDetails } = require("../models/Account");
const SubscriptionModel = require("../models/Subscription");
const { calculateFee } = require("../models/Fee");
const commonModel = require("../models/Common");
const { roundedBasedOnCurrency } = require("../helpers/getAmount");
const uuidV4 = require("uuid/v4");

const getFeeDetails = async (appCtx, { planId, amount, countryCode }) => {
  const euCountries = await DDB.getEuCountries(appCtx);
  let fee = 0;
  let feePercent = 0;
  if (
    !euCountries.includes(countryCode) &&
    !variables.topUpFeeDisabledCountriesISO2.includes(countryCode)
  ) {
    const { txFee, txFeePercent } = await calculateFee(appCtx, planId, amount);
    fee = txFee;
    feePercent = txFeePercent;
  }
  return { fee, feePercent };
};

const getTopupFee = async (appCtx, {
  contactId,
  amount,
  userCountryCode,
  senderAccountCurrencyCode
}) => {
  let fee = 0;
  let feePercent = 0;
  const { planId } = await SubscriptionModel.getContactSubscription(
    appCtx,
    contactId
  );
  const feeDetails = await getFeeDetails(appCtx, {
    planId,
    amount,
    countryCode: String(userCountryCode).toUpperCase()
  });
  fee = feeDetails.fee;
  const plan = await DDB.getPlanById(appCtx, planId);
  fee = await commonModel.feeConversion(appCtx, {
    planCurrencyCode: plan.currencyISO,
    senderAccountCurrencyCode,
    amount: fee,
    contactId
  });
  feePercent = feeDetails.feePercent;

  return {
    fee,
    feePercent
  };
};

const stripeHandleError = (error, errorCode) => {
  let customMessage;
  if (error.response.data && error.response.data.error) {
    const { code, decline_code: declineCode } = error.response.data.error;
    customMessage = stripeCodes[declineCode] || stripeCodes[code];
  }
  throw Object.assign(new Error(), {
    status: statusCodes.BAD_REQUEST,
    error: {
      code: errorCode,
      customMessage
    }
  });
};

const handleCardAssociation = async (appCtx, {
  contactId,
  userDetails,
  token,
  cardInfo
}) => {
  const stripeCardList = await DDB.getStripeCardTokens(appCtx, contactId);
  let stripeCustomerId,
    tokenId = uuid(),
    isCardExists = false,
    cardId = cardInfo.id;
  if (stripeCardList.length === 0) {
    const stripeCustomer = await Stripe.addCustomer(appCtx, {
      name: `${userDetails.latinFirstName} ${userDetails.latinLastName}`,
      email: userDetails.emailAddress,
      token,
      phone: userDetails.mobileNumber,
      addressLine1: userDetails.addressLine1,
      city: userDetails.city,
      state: userDetails.state,
      countryCode: userDetails.countryCode
    }).catch(error => {
      stripeHandleError(error, 40050);
    });
    stripeCustomerId = stripeCustomer.id;
  } else {
    stripeCustomerId = stripeCardList[0].externalCustomerId;
    const existingCard = stripeCardList.find(
      card => card.cardFingerprint === cardInfo.fingerprint
    );
    if (!existingCard) {
      await Stripe.associateCustomerAndCard(appCtx, {
        customerId: stripeCustomerId,
        token
      }).catch(error => {
        stripeHandleError(error, 40048);
      });
    } else {
      tokenId = existingCard.tokenId;
      cardId = existingCard.cardId;
      isCardExists = true;
    }
  }

  return {
    stripeCustomerId,
    isCardExists,
    tokenId,
    cardId
  };
};

const createPaymentProcessorToken = async (appCtx, values) => {
  const {
    contactId,
    partnerId,
    tokenId,
    token,
    stripeCustomerId,
    processor,
    cardInfo,
    saveCard,
    paymentProcessorTransactionType
  } = values;
  const formattedCardNumber = String(cardInfo.last4).padStart(variables.cardNumberLength, "*");

  const data = {
    tokenId,
    contactId,
    partnerId,
    paymentProcessorId: processor.paymentProcessorId,
    paymentProcessor: processor.paymentProcessor,
    defaultCard: false,
    isActive: true,
    token,
    cardNumber: formattedCardNumber,
    expiryMonth: cardInfo.exp_month,
    expiryYear: cardInfo.exp_year,
    cardType: cardInfo.brand,
    paymentService: paymentProcessorTransactionType,
    issuingCountry: cardInfo.country,
    cardLast4Digits: cardInfo.last4,
    cardSaved: saveCard,
    cardCvcCheck: cardInfo.cvc_check,
    cardId: cardInfo.id,
    cardFingerprint: cardInfo.fingerprint,
    externalCustomerId: stripeCustomerId
  };
  await DDB.createCardToken(appCtx, data);
  await CRM.createPaymentTokenRecord(appCtx, {
    token,
    tokenId,
    cardType:
      String(cardInfo.brand).toUpperCase() === "VISA"
        ? `${cardInfo.brand}_${cardInfo.funding}`
        : cardInfo.brand,
    cardNumber: cardInfo.last4,
    expiryMonth: cardInfo.exp_month,
    expiryYear: cardInfo.exp_year,
    contactId,
    paymentProcessorId: processor.paymentProcessorId,
    issuingCountry: cardInfo.country,
    cardSaved: saveCard,
    cardId: cardInfo.id,
    cardFingerprint: cardInfo.fingerprint,
    externalCustomerId: stripeCustomerId
  });
};

const getPaymentIntentError = error => {
  const errorBody = {
    code: "",
    declineCode: "",
    failureCode: "",
    failureReason: ""
  };

  if (error.response.data && error.response.data.error) {
    const {
      payment_intent: paymentIntent,
      code,
      decline_code: declineCode
    } = error.response.data.error;

    if (code) {
      errorBody["code"] = code;
    }

    if (declineCode) {
      errorBody["declineCode"] = declineCode;
    }

    if (paymentIntent && paymentIntent.charges && paymentIntent.charges.data) {
      const [charge = {}] = paymentIntent.charges.data;
      const {
        failure_code: failureCode,
        failure_message: failureMessage,
        outcome = {}
      } = charge;
      const {
        reason,
        network_status: networkStatus,
        type,
        seller_message: sellerMessage
      } = outcome;
      errorBody.failureCode = [failureCode, reason].join(";");
      errorBody.failureReason = [
        failureMessage,
        networkStatus,
        type,
        sellerMessage
      ].join(";");
    }
  }
  return errorBody;
};

const handleStripePaymentIntent = (
  appCtx,
  keys,
  paymentIntentBody
) => {
  const { contactId, transactionId } = keys;
  return Stripe.createPaymentIntent(appCtx, paymentIntentBody).catch(
    async error => {
      const { code, declineCode, failureCode, failureReason } =
        getPaymentIntentError(error);
      const updateTransactionData = {
        transactionStatus: variables.processorTransactionStatus.EXCEPTION,
        failureCode,
        failureReason
      };
      await DDB.updatePaymentItem(
        appCtx,
        { contactId, paymentId: transactionId },
        updateTransactionData
      );

      await SQS.sendMessageCRMUpdateProcessorTransaction(appCtx, {
        ...updateTransactionData,
        transactionId
      });
      throw Object.assign(new Error(), {
        status: statusCodes.BAD_REQUEST,
        error: {
          code: 40084,
          customMessage: stripeCodes[declineCode] || stripeCodes[code]
        }
      });
    }
  );
};

const getStripeCardInfo = async (appCtx, token) => {
  if (!token) {
    throw Object.assign(new Error(), {
      status: statusCodes.BAD_REQUEST,
      error: {
        code: 40085
      }
    });
  }

  const cardInfo = await Stripe.getCardInfo(appCtx, token).catch(() => {
    throw Object.assign(new Error(), {
      status: statusCodes.BAD_REQUEST,
      error: {
        code: 40089
      }
    });
  });

  if (
    !variables.stripeAllowedCardBrandForTopup.includes(
      cardInfo.brand.toUpperCase()
    )
  ) {
    throw Object.assign(new Error(), {
      status: statusCodes.BAD_REQUEST,
      error: {
        code: 40087
      }
    });
  }
  return cardInfo;
};

const partnerInvoiceStripePaymentIntent = (appCtx, keys, paymentIntentBody) => {
  const { transactionId, invoiceId } = keys;
  return Stripe.createPartnerInvoicePaymentIntent(
    appCtx,
    paymentIntentBody
  ).catch(async (error) => {
    const { code, declineCode, failureCode, failureReason } =
      getPaymentIntentError(error);
    const updateTransactionData = {
      transactionStatus: variables.invoicePaymentTransactionStatus.EXCEPTION,
      failureCode,
      failureReason
    };
    await CRM.updatePartnerInvoiceTransactionRecord(appCtx, transactionId,{
      ...updateTransactionData,
      transactionId
    });

    await CRM.updatePartnerInvoice(appCtx, invoiceId, {
      invoiceStatus: variables.invoiceStatus.PAYMENT_FAILED
    });

    throw Object.assign(new Error(), {
      status: statusCodes.BAD_REQUEST,
      error: {
        code: 40084,
        customMessage: stripeCodes[declineCode] || stripeCodes[code]
      }
    });
  });
};


const processStripeUnsavedCardPayment = async (appCtx, requestBody) => {
  const {
    contactId,
    partnerId,
    transactionId,
    planId,
    token,
    userDetails,
    processor,
    amount,
    currency,
    paymentType,
    manualResub = false
  } = requestBody;

  const cardInfo = await getStripeCardInfo(appCtx, token);

  const { stripeCustomerId, isCardExists, tokenId, cardId } =
    await handleCardAssociation(appCtx, {
      contactId,
      userDetails,
      token,
      cardInfo
    });

  if (!isCardExists) {
    await createPaymentProcessorToken(appCtx, {
      contactId,
      partnerId,
      tokenId,
      token,
      stripeCustomerId,
      processor,
      cardInfo,
      saveCard: false,
      paymentProcessorTransactionType: paymentType
    });
  }

  const createTransactionInputs = {
    amount,
    currencyCode: currency,
    transactionType: paymentType,
    transactionStatus: variables.processorTransactionStatus.PENDING,
    reference: transactionId,
    transactionId,
    contactId,
    tokenId,
    paymentMethod: variables.paymentMethods.CREDITCARD,
    paymentProcessorId: processor.paymentProcessorId,
    paymentProcessor: processor.paymentProcessor,
    planId
  };

  await DDB.createPaymentItem(appCtx, createTransactionInputs);
  await CRM.createPaymentTransactionRecord(
    appCtx,
    createTransactionInputs
  );

  const paymentRequest = {
    amount,
    currency,
    customerId: stripeCustomerId,
    cardId,
    metadata: {
      transactionId,
      transactionType: paymentType,
      manualResub
    }
  };

  const paymentResponse = await handleStripePaymentIntent(
    appCtx,
    { contactId, transactionId },
    paymentRequest
  );

  return {
    paymentStatus: paymentResponse.status,
    clientSecret: paymentResponse.client_secret,
    transactionId
  };
};

const processStripeSavedCardPayment = async (appCtx, requestBody) => {
  const {
    contactId,
    transactionId,
    planId,
    tokenId,
    processor,
    amount,
    currency,
    paymentType,
    manualResub = false
  } = requestBody;

  const paymentProcessorToken = await DDB.getPaymentProcessorToken(appCtx, {
    contactId,
    tokenId
  });

  if (
    !paymentProcessorToken.cardId ||
    paymentProcessorToken.contactId !== contactId
  ) {
    throw Object.assign(new Error(), {
      status: statusCodes.BAD_REQUEST,
      error: {
        code: 40052
      }
    });
  }

  if (
    String(paymentProcessorToken.paymentProcessor).toUpperCase() !==
    variables.paymentProcessor.STRIPE
  ) {
    throw Object.assign(new Error(), {
      status: statusCodes.BAD_REQUEST,
      error: {
        code: 40085
      }
    });
  }

  const createTransactionInputs = {
    amount,
    currencyCode: currency,
    transactionType: paymentType,
    transactionStatus: variables.processorTransactionStatus.PENDING,
    reference: transactionId,
    transactionId,
    contactId,
    tokenId,
    paymentMethod: variables.paymentMethods.CREDITCARD,
    paymentProcessorId: processor.paymentProcessorId,
    paymentProcessor: processor.paymentProcessor,
    planId
  };

  await DDB.createPaymentItem(appCtx, createTransactionInputs);
  await CRM.createPaymentTransactionRecord(appCtx, createTransactionInputs);

  const paymentRequest = {
    amount,
    currency,
    customerId: paymentProcessorToken.externalCustomerId,
    cardId: paymentProcessorToken.cardId,
    metadata: {
      transactionId,
      transactionType: paymentType,
      manualResub
    }
  };

  const paymentResponse = await handleStripePaymentIntent(
    appCtx,
    { contactId, transactionId },
    paymentRequest
  );

  return {
    paymentStatus: paymentResponse.status,
    clientSecret: paymentResponse.client_secret,
    transactionId
  };
};

exports.getAvsAndCvcCheck = (paymentMethodDetails) => {
  let avsCheck, cvcCheck;
  if (
    paymentMethodDetails.card &&
    Object.keys(paymentMethodDetails.card.checks).length
  ) {
    avsCheck = Object.keys(paymentMethodDetails.card.checks)
      .filter(key => String(key).toLowerCase() !== "cvc_check")
      .map(key => `${key}: ${paymentMethodDetails.card.checks[key]}`)
      .join(", ");
    cvcCheck = paymentMethodDetails.card.checks["cvc_check"];
  }
  return { avsCheck, cvcCheck };
};

exports.topupPayment = async (appCtx, values) => {
  const {
    contactId,
    partnerId,
    token,
    accountId,
    paymentChannel,
    amount,
    transactionId,
    saveCard,
    virtualCardRoute
  } = values;

  const cardInfo = await getStripeCardInfo(appCtx, token);

  const userDetails = await UserModel.getById(appCtx, contactId);
  if (userDetails.userStatus !== "Active") {
    throw Object.assign(new Error(), {
      status: statusCodes.FORBIDDEN,
      error: {
        code: 40301
      }
    });
  }

  const senderAccountDetails = await accountDetails(appCtx, accountId);
  if (senderAccountDetails.accountHolder.memberReference !== contactId) {
    throw Object.assign(new Error(), {
      status: statusCodes.BAD_REQUEST,
      error: {
        code: 40051
      }
    });
  }

  if (
    variables.topUpCurrencies.STRIPE.disabled.includes(
      senderAccountDetails.basicAccount.currencyCode
    )
  ) {
    throw Object.assign(new Error(), {
      status: statusCodes.BAD_REQUEST,
      error: {
        code: 40088
      }
    });
  }

  if (
    senderAccountDetails.basicAccount.currencyCode === "JPY" &&
    amount < variables.stripeJPYMinTopUpAmount
  ) {
    throw Object.assign(new Error(), {
      status: statusCodes.BAD_REQUEST,
      error: {
        code: 40091
      }
    });
  }

  const processor = await CRM.getPaymentProcessors(
    appCtx,
    partnerId,
    variables.paymentProcessorTransactionTypes.LOAD,
    paymentChannel,
    variables.paymentProcessor.STRIPE
  );

  if (!processor.paymentProcessorId) {
    throw Object.assign(new Error(), {
      status: statusCodes.NOT_FOUND,
      error: {
        code: 40411
      }
    });
  }

  const { fee, feePercent }  = await getTopupFee(appCtx, {
    contactId,
    amount,
    userCountryCode: userDetails.countryCode,
    senderAccountCurrencyCode: senderAccountDetails.basicAccount.currencyCode
  });

  const { stripeCustomerId, isCardExists, tokenId, cardId } = await handleCardAssociation(appCtx, {
    contactId,
    userDetails,
    token,
    cardInfo
  });

  if (!isCardExists) {
    await createPaymentProcessorToken(appCtx, {
      contactId,
      partnerId,
      tokenId,
      token,
      stripeCustomerId,
      processor,
      cardInfo,
      saveCard,
      paymentProcessorTransactionType: variables.paymentProcessorTransactionTypes.LOAD
    });
  }

  const totalAmount = parseFloat(
    roundedBasedOnCurrency(
      Number(amount) + Number(fee),
      senderAccountDetails.basicAccount.currencyCode
    ).toFixed(variables.toFixedDecimalDigit)
  );
  const createTransactionInputs = {
    amount: totalAmount,
    fee: parseFloat(Number(fee).toFixed(variables.toFixedDecimalDigit)),
    feePercent: Number(feePercent),
    currencyCode: senderAccountDetails.basicAccount.currencyCode,
    tokenId,
    transactionType: variables.paymentProcessorTransactionTypes.LOAD,
    transactionStatus: variables.processorTransactionStatus.PENDING,
    transactionId,
    paymentProcessorId: processor.paymentProcessorId,
    paymentProcessor: processor.paymentProcessor,
    accountId,
    contactId,
    partnerId
  };

  await DDB.createPaymentItem(appCtx, createTransactionInputs);
  await CRM.createPaymentTransactionRecord(appCtx, createTransactionInputs);

  const topupRequest = {
    amount: totalAmount,
    currency: senderAccountDetails.basicAccount.currencyCode,
    customerId: stripeCustomerId,
    cardId,
    amountMinusFee: roundedBasedOnCurrency(
      Number(amount),
      senderAccountDetails.basicAccount.currencyCode
    ),
    metadata: {
      transactionId,
      transactionType: variables.paymentProcessorTransactionTypes.LOAD
    }
  };
  if (virtualCardRoute) {
    topupRequest.metadata.activateVirtualCard = true;
  }
  const paymentResponse = await handleStripePaymentIntent(
    appCtx,
    { contactId, transactionId },
    topupRequest
  );

  const updateTransactionInputs = {
    reference: paymentResponse.id
  };

  await DDB.updatePaymentItem(
    appCtx,
    { contactId, paymentId: transactionId },
    updateTransactionInputs
  );
  await SQS.sendMessageCRMUpdateProcessorTransaction(appCtx, {
    ...updateTransactionInputs,
    transactionId
  });

  return {
    paymentStatus: paymentResponse.status,
    clientSecret: paymentResponse.client_secret,
    transactionId
  };
};

exports.recurringPayment = async (appCtx, request) => {
  const { contactId, amount, currency, planId, processorToken } = request;
  const transactionId = uuidV4();
  const createTransactionInputs = {
    amount,
    currencyCode: currency,
    transactionType: variables.paymentProcessorTransactionTypes.RE_SUBSCRIPTION,
    transactionStatus: variables.processorTransactionStatus.PENDING,
    reference: transactionId,
    transactionId,
    contactId,
    paymentProcessorId: processorToken.paymentProcessorId,
    paymentProcessor: processorToken.paymentProcessor,
    tokenId: processorToken.tokenId,
    planId
  };
  await DDB.createPaymentItem(appCtx, createTransactionInputs);
  const paymentRequest = {
    amount,
    currency,
    cardId: processorToken.cardId,
    customerId: processorToken.externalCustomerId,
    metadata: {
      transactionType:
        variables.paymentProcessorTransactionTypes.RE_SUBSCRIPTION,
      transactionId: transactionId
    }
  };

  const paymentResponse = await Stripe.offSessionPayment(
    appCtx,
    paymentRequest
  ).catch(async () => {
    await DDB.updatePaymentItem(
      appCtx,
      { contactId, paymentId: transactionId },
      {
        transactionStatus: variables.processorTransactionStatus.EXCEPTION
      }
    );
    createTransactionInputs.transactionStatus =
      variables.processorTransactionStatus.EXCEPTION;
  });
  await SQS.sendMessageCRMCreateProcessorTransaction(
    appCtx,
    createTransactionInputs
  );
  return {
    transactionId: paymentResponse.id,
    recurringStatus:
      paymentResponse.status === variables.stripeStatuses.SUCCEEDED
        ? "success"
        : "failed"
  };
};

exports.addCard = async (appCtx, values) => {
  const {
    contactId,
    partnerId,
    token,
    paymentProcessor,
    saveCard
  } = values;

  const cardInfo = await getStripeCardInfo(appCtx, token);

  const stripeCardList = await DDB.getStripeCardTokens(appCtx, contactId);
  let stripeCustomerId;
  if (stripeCardList.length === 0) {
    const userDetails = await UserModel.getById(appCtx, contactId);
    const stripeCustomerInfo = await Stripe.addCustomer(appCtx, {
      name: `${userDetails.latinFirstName} ${userDetails.latinLastName}`,
      email: userDetails.emailAddress,
      token,
      phone: userDetails.mobileNumber,
      addressLine1: userDetails.addressLine1,
      city: userDetails.city,
      state: userDetails.state,
      countryCode: userDetails.countryCode
    }).catch(error => {
      stripeHandleError(error, 40050);
    });
    stripeCustomerId = stripeCustomerInfo.id;
  } else {
    stripeCustomerId = stripeCardList[0].externalCustomerId;
    const existingCard = stripeCardList.find(card =>
      card.cardFingerprint === cardInfo.fingerprint
    );
    if (existingCard) {
      return {
        tokenId: existingCard.tokenId
      };
    }
    await Stripe.associateCustomerAndCard(appCtx, {
      customerId: stripeCustomerId,
      token
    }).catch(error => {
      stripeHandleError(error, 40048);
    });
  }

  const tokenId = uuid();
  await createPaymentProcessorToken(appCtx, {
    contactId,
    partnerId,
    tokenId,
    token,
    stripeCustomerId,
    processor: paymentProcessor,
    cardInfo,
    saveCard,
    paymentProcessorTransactionType: variables.paymentProcessorTransactionTypes.ADD_CARD
  });

  return {
    tokenId
  };
};

exports.reSubscriptionPayment = async (appCtx, requestBody) => {
  const {
    contactId,
    partnerId,
    transactionId,
    planId,
    token,
    tokenId,
    processor,
    amount,
    currency,
    paymentType,
    userDetails,
  } = requestBody;
  let response;
  if (tokenId) {
    response = await processStripeSavedCardPayment(appCtx, {
      contactId,
      transactionId,
      planId,
      tokenId,
      processor,
      amount,
      currency,
      paymentType,
      manualResub: true
    });
  } else {
    response = await processStripeUnsavedCardPayment(appCtx, {
      contactId,
      partnerId,
      transactionId,
      planId,
      token,
      userDetails,
      processor,
      amount,
      currency,
      paymentType,
      manualResub: true
    });
  }
  return response;
};

exports.membershipPayment = async (appCtx, values) => {
  const {
    contactId,
    partnerId,
    token,
    userDetails,
    planDetails,
    paymentChannel,
    amount,
    transactionId,
    saveCard,
    discountCodeDetails,
    productRef,
    cardDesign,
    shipping
  } = values;

  const cardData = await getStripeCardInfo(appCtx, token);

  const processor = await CRM.getPaymentProcessors(
    appCtx,
    partnerId,
    variables.paymentProcessorTransactionTypes.SUBSCRIPTION,
    paymentChannel,
    variables.paymentProcessor.STRIPE
  );

  if (!processor.paymentProcessorId) {
    throw Object.assign(new Error(), {
      status: statusCodes.NOT_FOUND,
      error: {
        code: 40411
      }
    });
  }

  const { stripeCustomerId, isCardExists, tokenId, cardId } =
    await handleCardAssociation(appCtx, {
      contactId,
      userDetails,
      token,
      cardInfo: cardData
    });

  if (!isCardExists) {
    await createPaymentProcessorToken(appCtx, {
      contactId,
      partnerId,
      tokenId,
      token,
      stripeCustomerId,
      processor,
      cardInfo: cardData,
      saveCard,
      paymentProcessorTransactionType: variables.paymentTypes.SUBSCRIPTION
    });
  }

  const totalAmount = parseFloat(
    roundedBasedOnCurrency(
      Number(amount),
      planDetails.currencyISO
    ).toFixed(variables.toFixedDecimalDigit)
  );

  await SQS.sendMessageProcessTxMonitoringRequest(appCtx, {
    contactId,
    reference: transactionId,
    amount: totalAmount,
    paymentId: transactionId,
    planId: planDetails.id,
    paymentType: variables.paymentProcessorTransactionTypes.SUBSCRIPTION,
    partnerId
  });

  const createTransactionInputs = {
    amount: totalAmount,
    currencyCode: planDetails.currencyISO,
    tokenId,
    transactionType: variables.paymentProcessorTransactionTypes.SUBSCRIPTION,
    transactionStatus: variables.processorTransactionStatus.PENDING,
    reference: transactionId,
    transactionId,
    paymentProcessorId: processor.paymentProcessorId,
    paymentProcessor: processor.paymentProcessor,
    discountCodeId: discountCodeDetails.discountCodeId,
    planId: planDetails.id,
    paymentMethod: variables.paymentMethods.CREDITCARD,
    contactId,
    partnerId,
    productRef,
    cardDesign,
    shipping
  };

  await DDB.createPaymentItem(appCtx, createTransactionInputs);
  await CRM.createPaymentTransactionRecord(appCtx, createTransactionInputs);

  const paymentRequest = {
    amount: totalAmount,
    currency: planDetails.currencyISO,
    customerId: stripeCustomerId,
    cardId,
    metadata: {
      transactionId,
      transactionType: variables.paymentProcessorTransactionTypes.SUBSCRIPTION
    }
  };
  const paymentResponse = await handleStripePaymentIntent(
    appCtx,
    { contactId, transactionId },
    paymentRequest
  );

  return {
    paymentStatus: paymentResponse.status,
    clientSecret: paymentResponse.client_secret,
    transactionId
  };
};

exports.createCardPayment = async (appCtx, values) => {
  const {
    contactId,
    partnerId,
    token,
    subscriptionId,
    amount,
    planId,
    currency,
    transactionId,
    transactionType,
    processor,
    preferredCardCurrency,
    discountCode,
    discountCodeId,
    productRef,
    cardDesign,
    shipping
  } = values;

  const cardInfo = await getStripeCardInfo(appCtx, token);
  if (
    currency === "JPY" &&
    amount < variables.stripeJPYMinTopUpAmount
  ) {
    throw Object.assign(new Error(), {
      status: statusCodes.BAD_REQUEST,
      error: {
        code: 40091
      }
    });
  }

  const userDetails = await UserModel.getById(appCtx, contactId);
  const { stripeCustomerId, isCardExists, tokenId, cardId } = await handleCardAssociation(appCtx, {
    contactId,
    userDetails,
    token,
    cardInfo
  });

  if (!isCardExists) {
    await createPaymentProcessorToken(appCtx, {
      contactId,
      partnerId,
      tokenId,
      token,
      stripeCustomerId,
      processor,
      cardInfo,
      saveCard: true,
      paymentProcessorTransactionType: transactionType
    });
  }

  const formatedAmount = parseFloat(
    roundedBasedOnCurrency(
      Number(amount),
      currency
    ).toFixed(variables.toFixedDecimalDigit)
  );
  const createTransactionInputs = {
    currencyCode: currency,
    transactionType,
    transactionStatus: variables.processorTransactionStatus.PENDING,
    amount: formatedAmount,
    tokenId,
    reference: transactionId,
    transactionId,
    contactId,
    planId,
    paymentMethod: variables.paymentMethods.CREDITCARD,
    paymentProcessorId: processor.paymentProcessorId,
    paymentProcessor: processor.paymentProcessor,
    preferredCardCurrency,
    discountCode,
    discountCodeId,
    productRef,
    cardDesign,
    shipping,
    subscriptionId
  };
  await DDB.createPaymentItem(appCtx, createTransactionInputs);
  await CRM.createPaymentTransactionRecord(appCtx, createTransactionInputs);

  const paymentRequest = {
    amount: formatedAmount,
    currency,
    customerId: stripeCustomerId,
    cardId,
    metadata: {
      transactionId,
      transactionType
    }
  };
  const paymentResponse = await handleStripePaymentIntent(
    appCtx,
    { contactId, transactionId },
    paymentRequest
  );

  return {
    paymentStatus: paymentResponse.status,
    clientSecret: paymentResponse.client_secret,
    transactionId
  };
};

exports.createVirtualCardPayment = async (appCtx, values) => {
  const {
    contactId,
    partnerId,
    token,
    amount,
    currency,
    transactionId,
    transactionType,
    virtualCardCurrency,
    paymentChannel,
    userDetails
  } = values;

  const processor = await CRM.getPaymentProcessors(
    appCtx,
    partnerId,
    variables.paymentProcessorTransactionTypes.SUBSCRIPTION,
    paymentChannel,
    variables.paymentProcessor.STRIPE
  );
  if (!processor.paymentProcessorId) {
    throw Object.assign(new Error(), {
      status: statusCodes.NOT_FOUND,
      error: {
        code: 40411
      }
    });
  }

  const cardInfo = await getStripeCardInfo(appCtx, token);
  if (
    currency === "JPY" &&
    amount < variables.stripeJPYMinTopUpAmount
  ) {
    throw Object.assign(new Error(), {
      status: statusCodes.BAD_REQUEST,
      error: {
        code: 40091
      }
    });
  }

  const { stripeCustomerId, isCardExists, tokenId, cardId } = await handleCardAssociation(appCtx, {
    contactId,
    userDetails,
    token,
    cardInfo
  });

  if (!isCardExists) {
    await createPaymentProcessorToken(appCtx, {
      contactId,
      partnerId,
      tokenId,
      token,
      stripeCustomerId,
      processor,
      cardInfo,
      saveCard: true,
      paymentProcessorTransactionType: transactionType
    });
  }

  const formatedAmount = parseFloat(
    roundedBasedOnCurrency(
      Number(amount),
      currency
    ).toFixed(variables.toFixedDecimalDigit));
  const createTransactionInputs = {
    amount: formatedAmount,
    currencyCode: currency,
    virtualCardCurrency,
    tokenId,
    transactionType,
    transactionStatus: variables.processorTransactionStatus.PENDING,
    reference: transactionId,
    transactionId,
    contactId,
    paymentProcessorId: processor.paymentProcessorId,
    paymentProcessor: processor.paymentProcessor,
    partnerId
  };

  await DDB.createPaymentItem(appCtx, createTransactionInputs);
  await CRM.createPaymentTransactionRecord(appCtx, createTransactionInputs);

  const paymentRequest = {
    amount: formatedAmount,
    currency,
    customerId: stripeCustomerId,
    cardId,
    metadata: {
      transactionId,
      transactionType
    }
  };
  const paymentResponse = await handleStripePaymentIntent(
    appCtx,
    { contactId, transactionId },
    paymentRequest
  );

  return {
    paymentStatus: paymentResponse.status,
    clientSecret: paymentResponse.client_secret,
    transactionId
  };
};

exports.partnerInvoicePayment = async (appCtx, requestBody) => {
  const { token, paymentType, currency, amount, processor, invoiceId } =
    requestBody;
  const cardInfo = await getStripeCardInfo(appCtx, token);
  const transactionId = uuid();
  const currencyId = await DDB.getCurrencyId(appCtx, currency);
  const cardExpiry = `${cardInfo.exp_month}/${cardInfo.exp_year}`;
  const maskedCardNumber = String(cardInfo.last4).padStart(
    variables.cardNumberLength,
    "*"
  );
  const issuingCountry = cardInfo.country;
  const createTransactionInputs = {
    amount,
    currencyCode: currency,
    transactionType: paymentType,
    transactionStatus: variables.invoicePaymentTransactionStatus.PENDING,
    reference: transactionId,
    transactionId,
    token,
    paymentMethod: variables.paymentMethods.CREDITCARD,
    paymentProcessorId: processor.paymentProcessorId,
    paymentProcessor: processor.paymentProcessor,
    invoiceId: invoiceId,
    cardType: cardInfo.brand,
    currencyId,
    cardExpiry,
    maskedCardNumber,
    issuingCountry
  };

  await CRM.createPartnerInvoiceTransactionRecord(
    appCtx,
    createTransactionInputs
  );
  await CRM.updatePartnerInvoice(appCtx, invoiceId, {
    paymentMethod: variables.invoicePaymentMethods.EXTERNAL_CARD,
    invoiceStatus: variables.invoiceStatus.PROCESSING,
    paymentCurrencyId: currencyId,
    transactionId
  });
  const paymentRequest = {
    amount,
    currency,
    token: token,
    metadata: {
      transactionId,
      transactionType: paymentType
    }
  };

  const paymentResponse = await partnerInvoiceStripePaymentIntent(
    appCtx,
    { transactionId, invoiceId },
    paymentRequest
  );
  return {
    paymentStatus: paymentResponse.status,
    clientSecret: paymentResponse.client_secret,
    transactionId
  };
};

exports.membershipUpgrade = async (appCtx, values) => {
  const {
    partnerId,
    contactId,
    userDetails,
    token,
    planDetails,
    paymentChannel,
    amount,
    transactionId,
    discountCodeDetails,
    saveCard,
    productRef,
    shipping,
    cardDesign
  } = values;

  const cardData = await getStripeCardInfo(appCtx, token);

  const processor = await CRM.getPaymentProcessors(
    appCtx,
    partnerId,
    variables.paymentProcessorTransactionTypes.SUBSCRIPTION,
    paymentChannel,
    variables.paymentProcessor.STRIPE
  );

  if (!processor.paymentProcessorId) {
    throw Object.assign(new Error(), {
      status: statusCodes.NOT_FOUND,
      error: {
        code: 40411
      }
    });
  }

  const { stripeCustomerId, isCardExists, cardId, tokenId } =
    await handleCardAssociation(appCtx, {
      contactId,
      userDetails,
      token,
      cardInfo: cardData,
    });

  if (!isCardExists) {
    await createPaymentProcessorToken(appCtx, {
      contactId,
      partnerId,
      tokenId,
      token,
      stripeCustomerId,
      processor,
      cardInfo: cardData,
      saveCard,
      paymentProcessorTransactionType: variables.paymentTypes.SUBSCRIPTION_UPGRADE
    });
  }

  const totalAmount = parseFloat(
    roundedBasedOnCurrency(
      Number(amount),
      planDetails.currencyISO
    ).toFixed(variables.toFixedDecimalDigit)
  );

  const createTransactionInputs = {
    amount: totalAmount,
    currencyCode: planDetails.currencyISO,
    tokenId,
    transactionType: variables.paymentProcessorTransactionTypes.SUBSCRIPTION_UPGRADE,
    transactionStatus: variables.processorTransactionStatus.PENDING,
    reference: transactionId,
    transactionId,
    paymentProcessorId: processor.paymentProcessorId,
    paymentProcessor: processor.paymentProcessor,
    discountCodeId: discountCodeDetails.discountCodeId,
    planId: planDetails.id,
    paymentMethod: variables.paymentMethods.CREDITCARD,
    contactId,
    partnerId,
    productRef,
    cardDesign,
    shipping
  };

  await DDB.createPaymentItem(appCtx, createTransactionInputs);
  await CRM.createPaymentTransactionRecord(appCtx, createTransactionInputs);

  const paymentRequest = {
    amount: totalAmount,
    currency: planDetails.currencyISO,
    customerId: stripeCustomerId,
    cardId,
    metadata: {
      transactionId,
      transactionType: variables.paymentProcessorTransactionTypes.SUBSCRIPTION_UPGRADE
    }
  };
  const paymentResponse = await handleStripePaymentIntent(
    appCtx,
    { contactId, transactionId },
    paymentRequest
  );

  return {
    paymentStatus: paymentResponse.status,
    clientSecret: paymentResponse.client_secret,
    transactionId
  };
};