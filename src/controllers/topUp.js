const userModel = require("../models/User");
const { statusCodes, errorResponseHandler, validate: auHelpersValidate } = require("au-helpers");
const validatorJs = require("validatorjs");
const variables = require("../variables");
const DDB = require("../models/DDB");
const { roundedBasedOnCurrency } = require("../helpers/getAmount");
const SubscriptionModel = require("../models/Subscription");
const commonModel = require("../models/Common");
const { topupPayment: topupPaymentByApexx } = require("../utilities/apexxPaymentProcessors");
const { topupPayment: topupPaymentByStripe } = require("../utilities/stripePaymentProcessors");
const { calculateFee } = require("../models/Fee");
const uuid = require("uuid/v4");

exports.initiate = ctx => {
  ctx.response.forbidden(statusCodes.FORBIDDEN, "Forbidden access");
};

const validate = (data, rules) => {
  const validation = new validatorJs(data, rules);

  if (validation.fails()) {
    throw Object.assign(new Error(), {
      status: 400,
      message: `Invalid Parameter(s): ${Object.keys(
        validation.errors.all()
      ).join(", ")}`,
      data: {
        errors: { "invalid-params": validation.errors.all() }
      }
    });
  }
  return validation.passes();
};

const isCurrencyDisabled = (partner, currencyCode) => {
  if (partner.regulatedEntity.toUpperCase() === variables.regulatedEntity.COINX) {
    return variables.topUpCurrencies.STRIPE.disabled.includes(currencyCode);
  }
  return variables.topUpCurrencies.APEXX.disabled.includes(currencyCode);
};

exports.draft = async ctx => {
  try {
    throw Object.assign(new Error(), {
      status: statusCodes.FORBIDDEN,
      error: {
        code: 40301
      }
    });
    const { contactid: contactId, partnerid: partnerId } = ctx.request.headers;
    const requestData = { ...ctx.request.body };
    validate(
      { ...requestData, contactId, partnerId },
      {
        contactId: "required|regex:/^[a-zA-Z0-9-]{36}$/",
        partnerId: "required|regex:/^[a-zA-Z0-9-]{36}$/",
        amount: "required|numeric|min:10",
        currencyCode: "required|regex:/^[A-Z]{3}$/",
        issuingCountry: "required_if:issuingCountry,|regex:/^[A-Z]{2}$/"
      }
    );
    const userDetails = await userModel.getById(ctx.appCtx, contactId);
    if (userDetails.userStatus !== "Active") {
      throw Object.assign(new Error(), {
        status: statusCodes.FORBIDDEN,
        error: {
          code: 40301
        }
      });
    }
    const partner = await DDB.getPartnerById(ctx.appCtx, partnerId);

    if (isCurrencyDisabled(partner, requestData.currencyCode)) {
      throw Object.assign(new Error(), {
        status: statusCodes.BAD_REQUEST,
        error: {
          code: 40088
        }
      });
    }

    if (
      partner.regulatedEntity.toUpperCase() === variables.regulatedEntity.COINX
    ) {
      if (
        requestData.currencyCode === "JPY" &&
        requestData.amount < variables.stripeJPYMinTopUpAmount
      ) {
        throw Object.assign(new Error(), {
          status: statusCodes.BAD_REQUEST,
          error: {
            code: 40091
          }
        });
      }
    } else {
      await DDB.checkCountryApexxPaymentEnabled(
        ctx.appCtx,
        userDetails.countryCode
      );
    }

    const euCountries = await DDB.getEuCountries(ctx.appCtx);
    const sendingAmount = roundedBasedOnCurrency(
      requestData.amount,
      requestData.currencyCode
    );

    let response = {
      sendingAmount,
      sendingCurrencyCode: requestData.currencyCode,
      fee: 0,
      totalAmount: sendingAmount,
      receivingAmount: sendingAmount,
      receivingCurrencyCode: requestData.currencyCode
    };
    if (
      requestData.issuingCountry &&
      !euCountries.includes(requestData.issuingCountry) &&
      !variables.topUpFeeDisabledCountriesISO2.includes(
        requestData.issuingCountry
      )
    ) {
      const { planId } = await SubscriptionModel.getContactSubscription(
        ctx.appCtx,
        contactId
      );
      let { txFee } = await calculateFee(
        ctx.appCtx,
        planId,
        requestData.amount
      );
      const plan = await DDB.getPlanById(ctx.appCtx, planId);
      txFee = await commonModel.feeConversion(ctx.appCtx, {
        planCurrencyCode: plan.currencyISO,
        senderAccountCurrencyCode: requestData.currencyCode,
        amount: txFee,
        contactId
      });
      const fee = roundedBasedOnCurrency(txFee, requestData.currencyCode);
      response = {
        ...response,
        fee,
        totalAmount: sendingAmount + fee
      };
    }
    ctx.response.ok(response, "Topup draft created successfully");
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};

const topUpValidation = data => {
  const topUpRules = {
    contactId: "required|regex:/^[a-zA-Z0-9-]{36}$/",
    partnerId: "required|regex:/^[a-zA-Z0-9-]{36}$/",
    tokenId: "required_if:tokenId,",
    accountId: "required",
    paymentChannel: "required",
    paymentProcessor: "required_if:paymentProcessor,",
    amount: "required|numeric|min:10",
    saveCard: "required_if:saveCard,|boolean",
    token: "required_if:token,"
  };

  const validation = new validatorJs(data, topUpRules);

  if (validation.fails()) {
    throw Object.assign(new Error(), {
      response: {
        status: 400,
        message: `Invalid Parameter(s): ${Object.keys(
          validation.errors.all()
        ).join(", ")}`,
        data: {
          errors: { "invalid-params": validation.errors.all() }
        }
      }
    });
  }
  return validation.passes();
};

exports.payment = async ctx => {
  const {
    contactid: contactId,
    partnerid: partnerId,
    "content-type": contentType,
    "user-agent": userAgent,
    "accept-language": acceptLanguage,
    "accept": acceptBrowser
  } = ctx.req.headers;

  const {
    tokenId,
    accountId,
    paymentChannel,
    paymentProcessor = variables.paymentProcessor.APEXX,
    amount,
    saveCard = false,
    transactionId = uuid(),
    cardinalSessionId = null,
    virtualCardRoute,
    token
  } = ctx.request.body;

  const { origin } = ctx.req.headers || ctx.request.body;

  try {
    throw Object.assign(new Error(), {
      status: statusCodes.FORBIDDEN,
      error: {
        code: 40301
      }
    });
    topUpValidation({
      contactId,
      partnerId,
      paymentChannel,
      paymentProcessor,
      tokenId,
      accountId,
      amount,
      saveCard,
      token
    });
    let response;
    if (paymentProcessor === variables.paymentProcessor.STRIPE) {
      response = await topupPaymentByStripe(ctx.appCtx, {
        contactId,
        partnerId,
        token,
        accountId,
        paymentChannel,
        amount,
        transactionId,
        saveCard,
        virtualCardRoute
      });
    } else {
      response = await topupPaymentByApexx(ctx.appCtx, {
        contactId,
        partnerId,
        paymentChannel,
        paymentProcessor,
        tokenId,
        accountId,
        amount,
        saveCard,
        transactionId,
        cardinalSessionId,
        virtualCardRoute,
        origin,
        userAgent
      }, {
        contentType,
        userAgent,
        acceptLanguage,
        acceptBrowser
      });
    }
    if (virtualCardRoute) {
      return response;
    }
    ctx.response.ok(response, "TopUp process successful");
  } catch (error) {
    if (virtualCardRoute) {
      throw error;
    }
    errorResponseHandler(ctx, error);
  }
};

exports.getTopupEnabledCurrency = async ctx => {
  try {
    const { partnerid: partnerId } = ctx.req.headers;

    auHelpersValidate(
      { partnerId },
      { partnerId: `required|uuid-regex-rule` }
    );

    const partner = await DDB.getPartnerById(ctx.appCtx, partnerId);
    let enabledCurrency = variables.topUpCurrencies.APEXX.enabled;

    if (
      String(partner.regulatedEntity).toUpperCase() === variables.regulatedEntity.COINX
    ) {
      enabledCurrency = variables.topUpCurrencies.STRIPE.enabled;
    }

    ctx.response.ok(enabledCurrency, "Topup enabled currency list has been fetched successfully");
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};
