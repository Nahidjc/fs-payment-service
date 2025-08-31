"use strict";

const AWS = require("aws-sdk");
const { TracedService } = require("au-helpers").tracing;
const variables = require("../variables");
const config = require("../config");
const { statusCodes } = require("au-helpers");
const { removedFalsyAttribute } = require("au-helpers").objectHelpers;

AWS.config.update(config.aws.dynamodb);
const docClient = new AWS.DynamoDB.DocumentClient();

const cardTokenResponseMapper = (item) => ({
  tokenId: item.tokenId,
  contactId: item.contactId,
  partnerId: item.partnerId,
  token: item.token,
  alias: item.alias,
  cardNumber: item.cardNumber,
  expiryMonth: item.expiryMonth,
  expiryYear: item.expiryYear,
  cardType: item.cardType,
  paymentProcessorId: item.paymentProcessorId,
  paymentProcessor: item.paymentProcessor,
  paymentService: item.paymentService,
  tokenizationFlag: item.tokenizationFlag,
  isActive: item.isActive,
  defaultCard: item.defaultCard,
  issuingCountry: item.issuingCountry,
  createdAt: item.createdAt,
  cardId: item.cardId,
  cardFingerprint: item.cardFingerprint,
  externalCustomerId: item.externalCustomerId
});

exports.createPaymentItem = async (appCtx, values) => {
  const {
    transactionId,
    contactId,
    reference,
    transactionStatus,
    transactionStatusValue,
    transactionType,
    transactionTypeValue,
    paymentProcessorId,
    paymentProcessor,
    amount,
    currencyCode,
    currencyId,
    createdAt,
    failureCode = undefined,
    failureReason = undefined,
    avsCheck = undefined,
    tokenId = undefined,
    virtualCardCurrency = undefined,
    senderAccountId,
    currency,
    receiverFirstName,
    receiverLastName,
    receiverEmail,
    receiverMobile,
    expiryDate,
    createdOn,
    fee,
    feePercent,
    flagged,
    reason,
    discountCode,
    discountCodeId,
    planId,
    origin,
    paymentMethod,
    accountId,
    partnerId,
    productRef,
    cardDesign,
    shipping,
    preferredCardCurrency,
    subscriptionId
  } = values;

  const params = {
    TableName: variables.paymentsTable,
    Item: {
      paymentId: transactionId,
      contactId,
      reference,
      status: transactionStatus,
      statusValue: transactionStatusValue,
      paymentType: transactionType,
      paymentTypeValue: transactionTypeValue,
      paymentProcessorId,
      paymentProcessor,
      amount,
      currencyCode,
      currencyId,
      failureCode,
      failureReason,
      avsCheck,
      paymentProcessorTokenId: tokenId, // subscription process store tokenId as paymentProcessorTokenId
      createdAt: createdAt || new Date().toISOString(),
      senderAccountId,
      currency,
      receiverFirstName,
      receiverLastName,
      receiverEmail,
      receiverMobile,
      expiryDate,
      createdOn,
      fee,
      feePercent,
      flagged: flagged || false,
      reason,
      discountCode,
      discountCodeId,
      planId,
      origin,
      paymentMethod,
      accountId,
      partnerId,
      productRef,
      cardDesign,
      shipping,
      virtualCardCurrency,
      preferredCardCurrency,
      subscriptionId
    }
  };
  await appCtx.traced(TracedService.DDB, `create-payment-item`, async () => {
    return await docClient.put(params).promise();
  });
};

exports.updatePaymentItem = async (
  appCtx,
  { contactId, paymentId },
  values
) => {
  let updateExpression = "set ";
  let expressionAttributeValues = {};
  let expressionAttributeNames = {};
  const params = {
    TableName: variables.paymentsTable,
    Key: {
      contactId,
      paymentId
    },
    ReturnValues: "ALL_NEW"
  };

  if (!!values.reference) {
    updateExpression = updateExpression + " #i_reference  = :v_reference,";
    expressionAttributeNames["#i_reference"] = "reference";
    expressionAttributeValues[":v_reference"] = values.reference;
  }

  if (!!values.paymentProcessorId) {
    updateExpression =
      updateExpression + " paymentProcessorId  = :v_paymentProcessorId,";
    expressionAttributeValues[":v_paymentProcessorId"] =
      values.paymentProcessorId;
  }

  if (!!values.paymentProcessor) {
    updateExpression =
      updateExpression + " paymentProcessor  = :v_paymentProcessor,";
    expressionAttributeValues[":v_paymentProcessor"] = values.paymentProcessor;
  }

  if (!!values.transactionType) {
    updateExpression = updateExpression + " paymentType  = :v_paymentType,";
    expressionAttributeValues[":v_paymentType"] = values.transactionType;
  }

  if (!!values.transactionTypeValue) {
    updateExpression =
      updateExpression + " paymentTypeValue  = :v_paymentTypeValue,";
    expressionAttributeValues[":v_paymentTypeValue"] =
      values.transactionTypeValue;
  }

  if (!!values.transactionStatus) {
    updateExpression = updateExpression + " #i_status  = :v_status,";
    expressionAttributeNames["#i_status"] = "status";
    expressionAttributeValues[":v_status"] = values.transactionStatus;
  }

  if (!!values.transactionStatusValue) {
    updateExpression = updateExpression + " statusValue  = :v_statusValue,";
    expressionAttributeValues[":v_statusValue"] = values.transactionStatusValue;
  }

  if (!!values.currencyCode) {
    updateExpression = updateExpression + " currencyCode  = :v_currencyCode,";
    expressionAttributeValues[":v_currencyCode"] = values.currencyCode;
  }

  if (!!values.amount) {
    updateExpression = updateExpression + " amount  = :v_amount,";
    expressionAttributeValues[":v_amount"] = values.amount;
  }

  if (!!values.failureCode) {
    updateExpression = updateExpression + " failureCode  = :v_failureCode,";
    expressionAttributeValues[":v_failureCode"] = values.failureCode;
  }

  if (!!values.failureReason) {
    updateExpression = updateExpression + " failureReason  = :v_failureReason,";
    expressionAttributeValues[":v_failureReason"] = values.failureReason;
  }

  if (!!values.avsCheck) {
    updateExpression = updateExpression + " avsCheck  = :v_avsCheck,";
    expressionAttributeValues[":v_avsCheck"] = values.avsCheck;
  }

  if (!!values.tokenId) {
    updateExpression =
      updateExpression +
      " paymentProcessorTokenId  = :v_paymentProcessorTokenId,";
    expressionAttributeValues[":v_paymentProcessorTokenId"] = values.tokenId;
  }

  if (values.isConfirmed !== undefined) {
    updateExpression = updateExpression + " isConfirmed = :v_isConfirmed,";
    expressionAttributeValues[":v_isConfirmed"] = values.isConfirmed;
  }

  if (!!values.transactionFee) {
    updateExpression =
      updateExpression + " transactionFee  = :v_transactionFee,";
    expressionAttributeValues[":v_transactionFee"] = values.transactionFee;
  }
  if (!!values.shortURL) {
    updateExpression = updateExpression + " shortURL  = :v_shortURL,";
    expressionAttributeValues[":v_shortURL"] = values.shortURL;
  }

  if (!!values.flagged) {
    updateExpression = updateExpression + " flagged  = :v_flagged,";
    expressionAttributeValues[":v_flagged"] = values.flagged;
  }

  if (!!values.reason) {
    updateExpression = updateExpression + " reason  = :v_reason,";
    expressionAttributeValues[":v_reason"] = values.reason;
  }

  if (!!values.paymentMethod) {
    updateExpression = updateExpression + " paymentMethod  = :v_paymentMethod,";
    expressionAttributeValues[":v_paymentMethod"] = values.paymentMethod;
  }

  if (!!values.paymentAccountMaskedPan) {
    updateExpression =
      updateExpression +
      " paymentAccountMaskedPan  = :v_paymentAccountMaskedPan,";
    expressionAttributeValues[":v_paymentAccountMaskedPan"] =
      values.paymentAccountMaskedPan;
  }
  if (!!values.externalTransactionId) {
    updateExpression =
      updateExpression +
      " #i_externalTransactionId  = :v_externalTransactionId,";
    expressionAttributeNames["#i_externalTransactionId"] =
      "externalTransactionId";
    expressionAttributeValues[":v_externalTransactionId"] =
      values.externalTransactionId;
  }
  if (!!values.threeDs) {
    updateExpression = updateExpression + " #i_threeDs  = :v_threeDs,";
    expressionAttributeNames["#i_threeDs"] = "threeDs";
    expressionAttributeValues[":v_threeDs"] = values.threeDs;
  }
  if (!!values.hasLockValue) {
    expressionAttributeNames["#i_locked"] = "locked";
    if (values.hasLockValue.locked) {
      updateExpression = updateExpression + " #i_locked  = :v_locked,";
      expressionAttributeValues[":v_locked"] = values.hasLockValue.locked;
      params.ConditionExpression = "attribute_not_exists(locked)";
    } else {
      const removeLockedExpression = "remove #i_locked ";
      updateExpression = removeLockedExpression + updateExpression;
    }
  }

  if (!!values.chargeId) {
    updateExpression = updateExpression + " chargeId  = :v_chargeId,";
    expressionAttributeValues[":v_chargeId"] = values.chargeId;
  }

  if (!!values.cvcCheck) {
    updateExpression = updateExpression + " cvcCheck  = :v_cvcCheck,";
    expressionAttributeValues[":v_cvcCheck"] = values.cvcCheck;
  }

  if (!!values.cvvCheck) {
    updateExpression = updateExpression + " cvvCheck  = :v_cvvCheck,";
    expressionAttributeValues[":v_cvvCheck"] = values.cvvCheck;
  }

  if (Object.keys(expressionAttributeValues).length < 1) {
    throw {
      status: 400,
      message: "Missing update payment item values"
    };
  } else {
    updateExpression = updateExpression + " modifiedAt = :v_modifiedAt,";
    expressionAttributeValues[":v_modifiedAt"] = new Date().toISOString();

    updateExpression = updateExpression.substring(
      0,
      updateExpression.length - 1
    );
  }
  params.UpdateExpression = updateExpression;
  params.ExpressionAttributeValues = expressionAttributeValues;

  if (Object.keys(expressionAttributeNames).length) {
    params.ExpressionAttributeNames = expressionAttributeNames;
  }

  const data = await appCtx.traced(
    TracedService.DDB,
    `update-payment-item`,
    () => {
      return docClient.update(params).promise();
    }
  );

  return {
    transactionId: paymentId,
    transactionReference: data.Attributes.reference,
    paymentProcessorId: data.Attributes.paymentProcessorId,
    paymentProcessor: data.Attributes.paymentProcessor,
    contactId: contactId,
    transactionType: data.Attributes.paymentType,
    transactionTypeValue: data.Attributes.paymentTypeValue,
    transactionStatus: data.Attributes.status,
    transactionStatusValue: data.Attributes.statusValue,
    currencyCode: data.Attributes.currencyCode,
    currencyId: data.Attributes.currencyId,
    amount: data.Attributes.amount,
    createdAt: data.Attributes.createdAt,
    externalTransactionId: data.Attributes.externalTransactionId,
    locked: data.Attributes.locked
  };
};

exports.getPaymentItem = async (appCtx, { contactId, paymentId }) => {
  const params = {
    TableName: variables.paymentsTable,
    Key: {
      contactId,
      paymentId
    }
  };

  const data = await appCtx.traced(
    TracedService.DDB,
    `get-payment-item`,
    async () => {
      return await docClient.get(params).promise();
    }
  );

  if (!data.Item) {
    throw {
      status: 400,
      message: "Requested transaction not found"
    };
  }

  return {
    transactionId: paymentId,
    transactionReference: data.Item.reference,
    paymentProcessorId: data.Item.paymentProcessorId,
    paymentProcessor: data.Item.paymentProcessor,
    contactId: contactId,
    transactionType: data.Item.paymentType,
    transactionTypeValue: data.Item.paymentTypeValue,
    transactionStatus: data.Item.status,
    transactionStatusValue: data.Item.statusValue,
    currencyCode: data.Item.currencyCode,
    currencyId: data.Item.currencyId,
    amount: data.Item.amount,
    isConfirmed:
      data.Item.isConfirmed !== undefined ? data.Item.isConfirmed : false,
    createdAt: data.Item.createdAt,
    paymentMethod: data.Item.paymentMethod,
    externalTransactionId: data.Item.externalTransactionId,
    failureCode: data.Item.failureCode
  };
};

exports.getPaymentItemByPaymentId = async (appCtx, paymentId) => {
  const params = {
    TableName: variables.paymentsTable,
    // Key: {
    //   contactId,
    //   paymentId
    // }
    KeyConditionExpression: `paymentId = :paymentId`,
    ExpressionAttributeValues: {
      ":paymentId": paymentId
    }
  };

  let items = [];
  const getResults = async function(params) {
    const data = await appCtx.traced(
      TracedService.DDB,
      `get-payment-item-by-payment-id`,
      async () => {
        return await docClient.query(params).promise();
      }
    );
    data.Items.forEach((item) => {
      items.push(item);
    });

    if (data.LastEvaluatedKey) {
      params.ExclusiveStartKey = data.LastEvaluatedKey;
      await getResults(params);
    }
  };

  await getResults(params);

  if (!items.length) {
    return {};
  }
  const {
    reference,
    paymentProcessorId,
    paymentProcessor,
    contactId,
    paymentType,
    paymentTypeValue,
    status,
    statusValue,
    currencyCode,
    currencyId,
    amount,
    isConfirmed,
    createdAt,
    paymentProcessorTokenId,
    fee,
    feePercent,
    flagged,
    reason,
    paymentMethod,
    paymentAccountMaskedPan,
    discountCode,
    discountCodeId,
    origin,
    planId,
    externalTransactionId,
    cardLast4Digits,
    accountId,
    partnerId,
    productRef,
    cardDesign,
    shipping,
    locked,
    virtualCardCurrency,
    chargeId,
    cvcCheck,
    preferredCardCurrency,
    subscriptionId
  } = items[0];

  return {
    transactionId: paymentId,
    transactionReference: reference,
    paymentProcessorId,
    paymentProcessor,
    contactId,
    transactionType: paymentType,
    transactionTypeValue: paymentTypeValue,
    transactionStatus: status,
    transactionStatusValue: statusValue,
    currencyCode,
    currencyId,
    amount,
    isConfirmed: isConfirmed !== undefined ? isConfirmed : false,
    createdAt: createdAt,
    tokenId: paymentProcessorTokenId,
    fee,
    feePercent,
    flagged,
    reason,
    paymentMethod,
    paymentAccountMaskedPan,
    discountCode,
    discountCodeId,
    origin,
    planId,
    externalTransactionId,
    cardLast4Digits,
    accountId,
    partnerId,
    productRef,
    cardDesign,
    shipping,
    locked,
    virtualCardCurrency,
    chargeId,
    cvcCheck,
    preferredCardCurrency,
    subscriptionId
  };
};
exports.get3dsData = async (appCtx, paymentId, contactId) => {
  const params = {
    TableName: variables.paymentsTable,
    Key: {
      contactId,
      paymentId
    }
  };

  const data = await appCtx.traced(
    TracedService.DDB,
    `get-3ds-item`,
    async () => {
      return await docClient.get(params).promise();
    }
  );

  if (!data.Item) {
    return {};
  }
  return {
    externalTransactionId: data.Item.externalTransactionId,
    dirServerTxnId: data.Item.threeDs.dirServerTxnId,
    enrollment: data.Item.threeDs.enrollment
  };
};
exports.getCardTokens = async (appCtx, contactId) => {
  const params = {
    TableName: variables.cardTokensTable,
    IndexName: variables.cardTokensTableIndex.contactIdGSI,
    KeyConditionExpression: "contactId = :contactId",
    ExpressionAttributeValues: {
      ":contactId": contactId
    }
  };

  const list = [];

  const getResults = async function (params) {
    const result = await appCtx.traced(
      TracedService.DDB,
      `card-tokens::query::byContactId`,
      () => {
        return docClient.query(params).promise();
      }
    );

    result.Items.forEach((item) => {
      if (item.cardSaved !== false && item.token) {
        list.push(cardTokenResponseMapper(item));
      }
    });

    if (result.LastEvaluatedKey) {
      params.ExclusiveStartKey = result.LastEvaluatedKey;
      await getResults(params);
    }
  };

  await getResults(params);

  return list;
};

exports.getStripeCardTokens = async (appCtx, contactId) => {
  const params = {
    TableName: variables.cardTokensTable,
    IndexName: variables.cardTokensTableIndex.contactIdGSI,
    KeyConditionExpression: "contactId = :contactId",
    ExpressionAttributeValues: {
      ":contactId": contactId,
      ":paymentProcessor": "Stripe"
    },
    FilterExpression: "paymentProcessor = :paymentProcessor"
  };

  const list = [];

  const getResults = async function (params) {
    const result = await appCtx.traced(
      TracedService.DDB,
      `card-tokens::query::byContactId`,
      () => {
        return docClient.query(params).promise();
      }
    );

    result.Items.forEach((item) => {
      list.push(cardTokenResponseMapper(item));
    });

    if (result.LastEvaluatedKey) {
      params.ExclusiveStartKey = result.LastEvaluatedKey;
      await getResults(params);
    }
  };

  await getResults(params);

  return list;
};

exports.createCardToken = async (appCtx, values) => {
  const {
    tokenId,
    contactId,
    partnerId,
    paymentProcessorId,
    token,
    alias,
    cardNumber,
    expiryMonth,
    expiryYear,
    cardType,
    paymentProcessor,
    paymentService,
    tokenizationFlag,
    isActive,
    defaultCard,
    createdAt,
    issuingCountry,
    bin,
    cardIssuer,
    cardProductType,
    cardLast4Digits,
    cardCategory,
    cardAvsCheck,
    cardCvvCheck,
    cardCvcCheck,
    cardFastFunds,
    cardPayoutsEnabled,
    cardSaved,
    cardId,
    cardFingerprint,
    externalCustomerId
  } = values;

  const params = {
    TableName: variables.cardTokensTable,
    Item: {
      tokenId,
      contactId,
      partnerId,
      paymentProcessorId,
      token,
      alias: alias || null,
      cardNumber,
      expiryMonth,
      expiryYear,
      cardType,
      paymentProcessor,
      paymentService,
      tokenizationFlag: tokenizationFlag || "No",
      isActive: isActive || false,
      defaultCard: defaultCard || false,
      createdAt: createdAt || new Date().toISOString(),
      issuingCountry,
      bin,
      cardIssuer,
      cardProductType,
      cardLast4Digits,
      cardCategory,
      cardAvsCheck,
      cardCvvCheck,
      cardCvcCheck,
      cardFastFunds,
      cardPayoutsEnabled,
      cardSaved,
      cardId,
      cardFingerprint,
      externalCustomerId
    },
    ConditionExpression: "attribute_not_exists(tokenId)"
  };

  await appCtx.traced(TracedService.DDB, `create-card-token`, async () => {
    return docClient.put(params).promise();
  });
};

exports.getPaymentProcessorToken = async (appCtx, { contactId, tokenId }) => {
  const params = {
    TableName: variables.cardTokensTable,
    Key: {
      contactId,
      tokenId
    }
  };

  const data = await appCtx.traced(
    TracedService.DDB,
    `get-payment-processor-token`,
    async () => {
      return await docClient.get(params).promise();
    }
  );

  if (!data.Item) {
    return {};
  }
  return {
    tokenId: data.Item.tokenId,
    token: data.Item.token,
    contactId: data.Item.contactId,
    paymentProcessorId: data.Item.paymentProcessorId,
    paymentProcessor: data.Item.paymentProcessor,
    issuingCountry: data.Item.issuingCountry,
    bin: data.Item.bin,
    cardType: data.Item.cardType,
    cardNumber: data.Item.cardNumber,
    origin: data.Item.origin,
    expiryMonth: data.Item.expiryMonth,
    expiryYear: data.Item.expiryYear,
    cardLast4Digits: data.Item.cardLast4Digits,
    cardScheme: data.Item.cardScheme,
    cardSaved: data.Item.cardSaved,
    cardId: data.Item.cardId,
    externalCustomerId: data.Item.externalCustomerId
  };
};

exports.getPlanById = async (appCtx, id) => {
  const params = {
    TableName: variables.membershipPlanTable,
    Key: {
      id
    }
  };

  const data = await appCtx.traced(
    TracedService.DDB,
    `get-item-by-id`,
    async () => {
      return await docClient.get(params).promise();
    }
  );

  if (!data.Item) {
    throw {
      status: 404,
      title: "Plan details not found"
    };
  }
  return data.Item;
};

exports.updateCardToken = async (appCtx, keys, inputs) => {
  const params = {
    TableName: variables.cardTokensTable,
    Key: keys,
    ExpressionAttributeNames: Object.keys(inputs).reduce(
      (reduced, item) => Object.assign(reduced, { [`#n_${item}`]: item }),
      {}
    ),
    ExpressionAttributeValues: Object.keys(inputs).reduce(
      (reduced, item) =>
        Object.assign(reduced, { [`:v_${item}`]: inputs[item] }),
      {}
    ),
    UpdateExpression: `SET ${String(
      Object.keys(inputs).reduce((reduced, item) => {
        return `${reduced}#n_${item} = :v_${item},`;
      }, "")
    ).slice(0, -1)}`,
    ReturnValues: "ALL_NEW"
  };

  const data = await appCtx.traced(
    TracedService.DDB,
    `update-card-token`,
    async () => {
      return await docClient.update(params).promise();
    }
  );
  return data.Attributes;
};

exports.getEuCountries = async appCtx => {
  const params = {
    TableName: variables.countryTable,
    IndexName: variables.countryTableIndexes.idEuLSI,
    FilterExpression: "#eu = :eu",
    ExpressionAttributeNames: {
      "#eu": "eu",
      "#name": "name"
    },
    ExpressionAttributeValues: {
      ":eu": "Yes"
    },
    ProjectionExpression: "id, #name, iso3, iso2"
  };
  const response = await appCtx.traced(
    TracedService.DDB,
    `get-eu-countries`,
    () => {
      return docClient.scan(params).promise();
    }
  );
  if (!response.Items.length) {
    return [];
  }
  return response.Items.sort((a, b) => a.name.localeCompare(b.name)).map(
    country => country.iso2
  );
};

exports.getPartnerById = async (appCtx, partnerId) => {
  const params = {
    TableName: variables.partnersTable,
    Key: {
      partnerId
    }
  };

  const data = await appCtx.traced(
    TracedService.DDB,
    `get-partner-by-partnerId`,
    async () => {
      return docClient.get(params).promise();
    }
  );

  return data.Item ? data.Item : {};
};
exports.getUserSubscription = async (appCtx, contactId) => {
  const params = {
    TableName: variables.userSubscriptionTable,
    IndexName: "contactId-index",
    KeyConditionExpression: "contactId = :contactId",
    ExpressionAttributeValues: {
      ":contactId": contactId
    }
  };
  const items = [];
  const getResults = async (parameters) => {
    const results = await appCtx.traced(
      TracedService.DDB,
      `user-subscriptions::query::byContactId`,
      async () => {
        return docClient.query(parameters).promise();
      }
    );
    results.Items.forEach(item => {
      items.push(item);
    });
    if (results.LastEvaluatedKey) {
      parameters.ExclusiveStartKey = results.LastEvaluatedKey;
      await getResults(parameters);
    }
  };
  await getResults(params);
  let response = {};
  if (items.length) {
    response = sortByCreatedAt(items)[0];
  }
  return response;
};
const sortByCreatedAt = items => {
  return items.sort(
    (a, b) => +new Date(b.createdAt) - +new Date(a.createdAt)
  );
};

exports.getCountryByISO2 = async (appCtx, countryISO2) => {
  const params = {
    TableName: variables.countryTable,
    IndexName: variables.countryTableIndexes.iso2GSI,
    KeyConditionExpression: "#iso2 = :iso2",
    ExpressionAttributeNames: {
      "#iso2": "iso2"
    },
    ExpressionAttributeValues: {
      ":iso2": String(countryISO2).toUpperCase()
    },
    ProjectionExpression: "id,apexxPayment"
  };
  const data = await appCtx.traced(
    TracedService.DDB,
    `countries::query::iso2GSI`,
    async () => {
      return docClient.query(params).promise();
    }
  );
  return data.Items.length > 0 ? data.Items[0] : {};
};

exports.checkCountryApexxPaymentEnabled = (appCtx, countryCode) => {
  return this.getCountryByISO2(appCtx, countryCode).then(countryDetails => {
    if(String(countryDetails.apexxPayment).toUpperCase() === "NO"){
      throw Object.assign(new Error(), {
        status: statusCodes.BAD_REQUEST,
        error: {
          code: 40053
        }
      });
    }
    return countryDetails;
  });
};

exports.getShippingList = async (appCtx, partnerId, planCode = null) => {
  const params = {
    TableName: variables.shippingConfigurationTable,
    IndexName: variables.shippingConfigTableIndexes.partnerIdPlanCodeIndex,
    KeyConditionExpression: "#partnerId = :partnerId",
    ExpressionAttributeNames: { "#partnerId": "partnerId" },
    ExpressionAttributeValues: { ":partnerId": `${partnerId}` },
  };
  if (planCode) {
    params.KeyConditionExpression = `${params.KeyConditionExpression} AND #planCode = :planCode`;
    params.ExpressionAttributeNames["#planCode"] = "planCode";
    params.ExpressionAttributeValues[":planCode"] = `${planCode}`;
  }
  const data = await appCtx.traced(
    TracedService.DDB,
    `shipping-config::query::partnerId-planCode`,
    async () => {
      return docClient.query(params).promise();
    }
  );
  return data.Items;
};

exports.getCurrencyId = async (appCtx, currencyCode) => {
  const params = {
    TableName: variables.currencyTable,
    KeyConditionExpression: `#isoCurrencyCode = :isoCurrencyCode`,
    FilterExpression: "#stateCode = :stateCode",
    ExpressionAttributeNames: {
      "#isoCurrencyCode": "isoCurrencyCode",
      "#stateCode": "stateCode",
      "#id": "id"
    },
    ExpressionAttributeValues: {
      ":isoCurrencyCode": currencyCode,
      ":stateCode": 0
    },
    Select: "SPECIFIC_ATTRIBUTES",
    ProjectionExpression: "#id"
  };

  const data = await appCtx.traced(
    TracedService.DDB,
    `Currencies::Query::byCurrencyCode`,
    () => {
      return docClient.query(params).promise();
    }
  );

  if (!data.Items.length) {
    return "";
  }
  return data.Items[0].id;
};

