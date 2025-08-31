"use strict";

const { statusCodes } = require("au-helpers");
const variables = require("../variables");
const uuid = require("uuid/v4");
const UserModel = require("../models/User");
const { accountDetails } = require("../models/Account");
const DDB = require("../models/DDB");
const CRM = require("../models/CRM");
const SQS = require("../models/SQS");
const { getFormattedUserData, getTopupReturnAndCallbackUrl } = require("../helpers");
const SubscriptionModel = require("../models/Subscription");
const commonModel = require("../models/Common");
const apexxModel = require("../models/Apexx");
const { calculateFee } = require("../models/Fee");

const getFeeDetails = async (appCtx, { planId, amount, countryCode }) => {
  const euCountries = await DDB.getEuCountries(appCtx);
  let fee = 0;
  let feePercent = 0;
  if (
    !euCountries.includes(countryCode) &&
    !variables.topUpFeeDisabledCountriesISO2.includes(countryCode)
  ) {
    const { txFee, txFeePercent } = await calculateFee(
      appCtx,
      planId,
      amount
    );
    fee = txFee;
    feePercent = txFeePercent;
  }
  return { fee, feePercent };
};

const createApexxPayment = async request => {
  const {
    appCtx,
    tokenId,
    amount,
    accountId,
    currencyCode,
    contactId,
    paymentProcessor,
    userDetails,
    origin,
    realIp,
    transactionId,
    cardinalSessionId,
    userAgent
  } = request;

  let fee = 0;
  let feePercent = 0;
  const reference = transactionId;
  let createTransactionInputs = {
    amount: parseFloat(Number(amount).toFixed(variables.toFixedDecimalDigit)),
    currencyCode: currencyCode,
    transactionType: variables.paymentProcessorTransactionTypes.LOAD,
    transactionStatus: variables.processorTransactionStatus.PENDING,
    reference,
    transactionId,
    contactId,
    paymentProcessorId: paymentProcessor.paymentProcessorId,
    paymentProcessor: paymentProcessor.paymentProcessor,
    accountId
  };
  const paymentSource = await DDB.getPaymentProcessorToken(appCtx, {
    contactId,
    tokenId
  });
  const recipientDetails= getFormattedUserData(userDetails);
  recipientDetails.accountNumber = `${paymentSource.bin}${paymentSource.cardLast4Digits}`;
  createTransactionInputs = {
    ...createTransactionInputs,
    tokenId,
    origin
  };

  if (paymentSource.issuingCountry) {
    const { planId } = await SubscriptionModel.getContactSubscription(
      appCtx,
      contactId
    );
    const feeDetails = await getFeeDetails(appCtx, {
      planId,
      amount,
      countryCode: paymentSource.issuingCountry
    });
    fee = feeDetails.fee;
    const plan = await DDB.getPlanById(appCtx, planId);
    fee = await commonModel.feeConversion(appCtx, {
      planCurrencyCode: plan.currencyISO,
      senderAccountCurrencyCode: currencyCode,
      amount: fee,
      contactId
    });
    feePercent = feeDetails.feePercent;
  }
  const totalAmount = Number(amount) + Number(fee);
  createTransactionInputs = {
    ...createTransactionInputs,
    amount: parseFloat(Number(totalAmount).toFixed(variables.toFixedDecimalDigit)),
    fee: parseFloat(Number(fee).toFixed(variables.toFixedDecimalDigit)),
    feePercent: Number(feePercent)
  };
  await DDB.createPaymentItem(appCtx, {
    ...createTransactionInputs,
    tokenId: paymentSource.tokenId
  });
  const topupRequest = {
    sourceId: paymentSource.token,
    amount: parseFloat(Number(totalAmount).toFixed(variables.toFixedDecimalDigit)),
    currency: currencyCode,
    cardinalSessionId,
    reference,
    paymentType: variables.paymentProcessorTransactionTypes.LOAD,
    callbackUrl: `${variables.apexxUrls.topupCallback}`,
    recipientDetails,
    realIp,
    userAgent
  };
  const paymentResponse = await apexxModel
    .directPayment(appCtx, topupRequest)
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

  if (
    paymentResponse.three_ds &&
    paymentResponse.three_ds.three_ds_enrollment
  ) {
    const {
      acsURL,
      paReq,
      authentication_transaction_id: authTxnId
    } = paymentResponse.three_ds;
    const threeDsData = {
      dirServerTxnId: paymentResponse.three_ds.directory_server_transaction_id,
      enrollment: paymentResponse.three_ds.three_ds_enrollment
    };
    await DDB.updatePaymentItem(
      appCtx,
      { contactId, paymentId: transactionId },
      { threeDs: threeDsData, externalTransactionId: paymentResponse._id }
    );
    SQS.sendMessageCRMCreateProcessorTransaction(
      appCtx,
      createTransactionInputs
    );
    return {
      status: "success",
      transactionId,
      acsURL,
      paReq,
      authTxnId
    };
  } else {
    // 3ds disabled card.
    SQS.sendMessageCRMCreateProcessorTransaction(
      appCtx,
      createTransactionInputs
    );
    return { status: "success", transactionId };
  }
};

const directTopup = async request => {
  const {
    appCtx,
    amount,
    accountId,
    currencyCode,
    contactId,
    paymentProcessor,
    userDetails,
    partnerId,
    origin,
    dmParameters,
    ipAddress,
    virtualCardRoute
  } = request;
  let fee = 0;
  let feePercent = 0;
  const transactionId = uuid();
  const reference = transactionId;
  const tokenId = uuid();
  let createTransactionInputs = {
    amount: parseFloat(Number(amount).toFixed(variables.toFixedDecimalDigit)),
    currencyCode: currencyCode,
    tokenId,
    transactionType: variables.paymentProcessorTransactionTypes.LOAD,
    transactionStatus: variables.processorTransactionStatus.PENDING,
    reference,
    transactionId,
    contactId,
    paymentProcessorId: paymentProcessor.paymentProcessorId,
    paymentProcessor: paymentProcessor.paymentProcessor,
    accountId,
    partnerId,
    origin
  };
  const userData = getFormattedUserData(userDetails);
  const { planId } = await SubscriptionModel.getContactSubscription(
    appCtx,
    contactId
  );
  const feeDetails = await getFeeDetails(appCtx, {
    planId,
    amount,
    countryCode: userData.country
  });
  fee = feeDetails.fee;
  const plan = await DDB.getPlanById(appCtx, planId);
  //fee conversion
  fee = await commonModel.feeConversion(appCtx, {
    planCurrencyCode: plan.currencyISO,
    senderAccountCurrencyCode: currencyCode,
    amount: fee,
    contactId
  });
  feePercent = feeDetails.feePercent;

  const totalAmount = Number(amount) + Number(fee);
  createTransactionInputs = {
    ...createTransactionInputs,
    amount: parseFloat(Number(totalAmount).toFixed(variables.toFixedDecimalDigit)),
    fee: parseFloat(Number(fee).toFixed(variables.toFixedDecimalDigit)),
    feePercent: Number(feePercent)
  };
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
  await CRM.createPaymentTokenRecord(
    appCtx,
    {
      tokenId,
      contactId,
      paymentProcessorId: paymentProcessor.paymentProcessorId,
    });

  SQS.sendMessageCRMCreateProcessorTransaction(appCtx, createTransactionInputs);
  const { returnUrl, callbackUrl } = getTopupReturnAndCallbackUrl(virtualCardRoute);

  const topupRequest = {
    amount: parseFloat(Number(totalAmount).toFixed(variables.toFixedDecimalDigit)),
    currency: currencyCode,
    reference,
    paymentType: variables.paymentProcessorTransactionTypes.LOAD,
    callbackUrl,
    returnUrl: `${returnUrl}?id=${transactionId}`,
    userData,
    dmParameters,
    ipAddress
  };
  const paymentResponse = await apexxModel
    .initiateHPP(appCtx, topupRequest)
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

  return { frameUrl: paymentResponse.url, transactionId };
};

exports.topupPayment = async (appCtx, values, dmParameters) => {
  const {
    contactId,
    partnerId,
    paymentChannel,
    paymentProcessor = variables.paymentProcessor.APEXX,
    tokenId,
    accountId,
    amount,
    saveCard,
    transactionId,
    cardinalSessionId,
    virtualCardRoute,
    origin,
    userAgent
  } = values;

  const userDetails = await UserModel.getById(appCtx, contactId);
  if (userDetails.userStatus !== "Active") {
    throw Object.assign(new Error(), {
      status: statusCodes.FORBIDDEN,
      error: {
        code: 40301
      }
    });
  }
  await DDB.checkCountryApexxPaymentEnabled(appCtx, userDetails.countryCode);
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
    variables.topUpCurrencies.APEXX.disabled.includes(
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

  const processor = await CRM.getPaymentProcessors(
    appCtx,
    partnerId,
    variables.paymentProcessorTransactionTypes.LOAD,
    paymentChannel,
    paymentProcessor
  );

  if (!processor.paymentProcessorId) {
    throw Object.assign(new Error(), {
      status: statusCodes.NOT_FOUND,
      error: {
        code: 40411
      }
    });
  }
  let response;

  if (tokenId) {
    response = await createApexxPayment({
      appCtx,
      contactId,
      tokenId,
      accountId,
      amount,
      currencyCode: senderAccountDetails.basicAccount.currencyCode,
      paymentProcessor: processor,
      userDetails,
      origin,
      realIp: appCtx.ip,
      transactionId,
      cardinalSessionId,
      userAgent
    });
  } else {
    response = await directTopup({
      appCtx,
      contactId,
      accountId,
      amount,
      currencyCode: senderAccountDetails.basicAccount.currencyCode,
      saveCard,
      paymentProcessor: processor,
      userDetails,
      partnerId,
      origin,
      dmParameters,
      ipAddress: appCtx.ip,
      virtualCardRoute
    });
  }
  return response;
};


const processExceptionByCardPayment = async (
  appCtx,
  {
    transactionId,
    contactId,
    paymentType,
    createTransactionInputs,
    failureReason
  }
) => {
  await DDB.updatePaymentItem(
    appCtx,
    { contactId, paymentId: transactionId },
    {
      failureReason,
      transactionStatus: variables.processorTransactionStatus.EXCEPTION
    }
  );
  SQS.sendMessageCRMCreateProcessorTransaction(appCtx, {
    ...createTransactionInputs,
    transactionStatus: variables.processorTransactionStatus.EXCEPTION,
    transactionType: variables.paymentProcessorTransactionTypes[paymentType],
    failureReason
  });
};

exports.reSubscriptionPayment = async (appCtx, request) => {
  const {
    contactId,
    partnerId,
    amount,
    currency,
    transactionId,
    planId,
    paymentProcessor,
    paymentType,
    origin,
    dmParameters,
    ipAddress,
    countryCode
  } = request;

  await DDB.checkCountryApexxPaymentEnabled(appCtx, countryCode);

  const tokenId = uuid();

  const createTransactionInputs = {
    amount,
    currencyCode: currency,
    tokenId,
    transactionType: variables.paymentProcessorTransactionTypes.RE_SUBSCRIPTION,
    transactionStatus: variables.processorTransactionStatus.PENDING,
    reference: transactionId,
    transactionId,
    contactId,
    paymentMethod: variables.paymentMethods.CREDITCARD,
    paymentProcessorId: paymentProcessor.paymentProcessorId,
    paymentProcessor: paymentProcessor.paymentProcessor,
    planId,
    origin
  };

  await DDB.createPaymentItem(appCtx, createTransactionInputs);
  const userDetails = await UserModel.getById(appCtx, contactId);
  const userData = getFormattedUserData(userDetails);
  const paymentRequest = {
    paymentType: variables.paymentProcessorTransactionTypes[paymentType],
    amount,
    currency,
    reference: transactionId,
    transactionId,
    callbackUrl: `${variables.apexxUrls.membershipCallbackResub}?id=${transactionId}`,
    returnUrl: `${variables.apexxUrls.membershipReturnResub}?id=${transactionId}`,
    recurring: variables.apexxRecurringTypes.FIRST,
    userData,
    dmParameters,
    ipAddress
  };

  await DDB.createCardToken(appCtx, {
    tokenId,
    contactId,
    partnerId,
    paymentProcessorId: paymentProcessor.paymentProcessorId,
    paymentProcessor: paymentProcessor.paymentProcessor,
    defaultCard: false,
    isActive: true,
  });

  await CRM.createPaymentTokenRecord(appCtx, {
    tokenId,
    contactId,
    paymentProcessorId: paymentProcessor.paymentProcessorId,
  });

  const paymentResponse = await apexxModel
    .initiateHPP(appCtx, paymentRequest)
    .catch(async error => {
      await processExceptionByCardPayment(appCtx, {
        contactId,
        transactionId,
        createTransactionInputs,
        paymentType,
        failureReason: `processor HPP initiate failed`
      });
      throw error;
    });

  SQS.sendMessageCRMCreateProcessorTransaction(appCtx, {
    ...createTransactionInputs,
    transactionType: variables.paymentProcessorTransactionTypes[paymentType]
  });

  return { frameUrl: paymentResponse.url };
};

exports.createCardPayment = async (appCtx, request) => {
  const {
    contactId,
    partnerId,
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
    shipping,
    origin,
    dmParameters,
    ipAddress
  } = request;

  const tokenId = uuid();
  const userDetails = await UserModel.getById(appCtx, contactId);
  await DDB.checkCountryApexxPaymentEnabled(appCtx, userDetails.countryCode);

  const createTransactionInputs = {
    currencyCode: currency,
    transactionType,
    transactionStatus: variables.processorTransactionStatus.PENDING,
    amount,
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
    subscriptionId,
    origin
  };

  await DDB.createPaymentItem(appCtx, createTransactionInputs);
  await DDB.createCardToken(
    appCtx,
    {
      tokenId,
      contactId,
      partnerId,
      paymentProcessorId: processor.paymentProcessorId,
      paymentProcessor: processor.paymentProcessor,
      defaultCard: false,
      isActive: true
    });
  await CRM.createPaymentTokenRecord(
    appCtx,
    {
      tokenId,
      contactId,
      paymentProcessorId: processor.paymentProcessorId,
    });

  await SQS.sendMessageCRMCreateProcessorTransaction(
    appCtx,
    createTransactionInputs
  );
  const userData = getFormattedUserData(userDetails);
  const paymentRequest = {
    paymentType: transactionType,
    amount,
    currency,
    reference: transactionId,
    transactionId,
    callbackUrl: `${variables.apexxUrls.cardPurchaseCallback}?id=${transactionId}`,
    returnUrl: `${variables.apexxUrls.cardPurchaseReturn}?id=${transactionId}`,
    userData,
    dmParameters,
    ipAddress
  };

  const paymentResponse = await apexxModel
    .initiateHPP(appCtx, paymentRequest)
    .catch(async error => {
      await processExceptionByCardPayment(appCtx, {
        contactId,
        createTransactionInputs,
        transactionId,
        paymentType: transactionType,
        failureReason: `processor HPP initiate failed`
      });
      throw error;
    });

  return { frameUrl: paymentResponse.url, transactionId };
};

exports.partnerInvoicePayment = async (appCtx, request) => {
  const {
    paymentProcessor,
    paymentAmount,
    paymentCurrency,
    invoiceDetails,
    origin,
    dmParameters
  } = request;

  await DDB.checkCountryApexxPaymentEnabled(appCtx, invoiceDetails.countryCode);

  const transactionId = uuid();
  const transactionInputs = {
    amount: parseFloat(
      Number(paymentAmount).toFixed(variables.toFixedDecimalDigit)
    ),
    currencyCode: paymentCurrency,
    invoiceId: invoiceDetails.invoiceId,
    transactionId,
    reference: transactionId,
    origin,
    transactionStatus: variables.processorTransactionStatus.PENDING,
    paymentProcessorId: paymentProcessor.paymentProcessorId,
    paymentProcessor: paymentProcessor.paymentProcessor
  };

  await CRM.createPartnerInvoiceTransactionRecord(appCtx, transactionInputs);

  await CRM.updatePartnerInvoice(appCtx, invoiceDetails.invoiceId, {
    paymentMethod: variables.invoicePaymentMethods.EXTERNAL_CARD,
    invoiceStatus: variables.invoiceStatus.PROCESSING,
    paymentCurrency,
    transactionId
  });

  const paymentRequest = {
    amount: parseFloat(
      Number(paymentAmount).toFixed(variables.toFixedDecimalDigit)
    ),
    currency: paymentCurrency,
    reference: transactionId,
    transactionId,
    ipAddress: appCtx.ip,
    dmParameters,
    callbackUrl: `${variables.apexxUrls.partnerInvoiceCallback}?id=${transactionId}`,
    returnUrl: `${variables.apexxUrls.partnerInvoiceReturn}?id=${transactionId}`,
    userData: {
      id: invoiceDetails.invoiceId,
      firstName: invoiceDetails.firstName,
      lastName: invoiceDetails.lastName,
      postCode: invoiceDetails.postCode,
      email: invoiceDetails.emailAddress,
      city: invoiceDetails.city,
      country: String(invoiceDetails.countryCode).toUpperCase(),
      address: invoiceDetails.address
    }
  };
  const paymentResponse = await apexxModel
    .initiateHPP(appCtx, paymentRequest)
    .catch(async error => {
      await CRM.updatePartnerInvoiceTransactionRecord(appCtx, transactionId, {
        failureReason: "Failed to initiate HPP",
        transactionStatus: variables.processorTransactionStatus.EXCEPTION
      });
      throw error;
    });
  return { frameUrl: paymentResponse.url, transactionId };
};
