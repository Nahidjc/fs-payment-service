"use strict";

const { errorResponseHandler, statusCodes, validate } = require("au-helpers");
const variables = require("../variables/index");
const TOTP = require("../models/TOTP");
const { accountDetails, virtualCardList } = require("../models/Account");
const { payment } = require("../controllers/topUp");
const { getTotpConfirmTokenObject } = require("../helpers");
const DDB = require("../models/DDB");
const { createPaymentV2 } = require("../controllers/payments");
const KYC = require("../models/KYC");
const User = require("../models/User");

exports.activateInitiate = async ctx => {
  try {
    const contactId = ctx.req.headers.contactid;
    const {
      virtualCardId,
      paymentChannel,
      paymentProcessor = variables.paymentProcessor.APEXX,
      amount,
      returnUrl,
      token
    } = ctx.request.body;

    const validationRules = {
      contactId: `required|regex:${variables.idValidationRegex}`,
      virtualCardId: `required|regex:${variables.idValidationRegex}`,
      paymentChannel: "required",
      paymentProcessor: "required_if:paymentProcessor,",
      amount: "required|numeric|min:10",
      returnUrl: "required",
      token: "required_if:token,"
    };
    validate(
      {
        contactId,
        virtualCardId,
        paymentChannel,
        paymentProcessor,
        amount,
        returnUrl,
        token
      },
      validationRules
    );

    const userDetails = await User.getById(ctx.appCtx, contactId);
    if (variables.topupDisabledCountries.includes(userDetails.countryCode)) {
      throw Object.assign(new Error(), {
        status: statusCodes.FORBIDDEN,
        error: {
          code: 40304
        }
      });
    }

    const account = await accountDetails(ctx.appCtx, virtualCardId);

    if (account.accountHolder.memberReference !== contactId) {
      throw Object.assign(new Error(), {
        status: statusCodes.BAD_REQUEST,
        error: {
          code: 40051
        }
      });
    }
    if (account.basicAccount.status !== variables.accountStatus.Active) {
      throw Object.assign(new Error(), {
        status: statusCodes.BAD_REQUEST,
        error: {
          code: 40054
        }
      });
    }

    const drafterResponse = await getConfirmToken(
      ctx,
      variables.drafterTypes.FIAT_VIRTUAL_CARD_ACTIVATE_PAYMENT_INIT,
      ctx.request.body
    );

    ctx.response.ok(
      {
        draftId: drafterResponse.draftId,
        confirmToken: drafterResponse.confirmToken
      },
      "Activation request is initiated successfully"
    );
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};

const getConfirmToken = async (ctx, draftType, draftData) => {
  return TOTP.main(
    getTotpConfirmTokenObject(ctx, draftType, draftData),
    variables.drafterArn
  ).catch(error => {
    ctx.log.error(error);
    throw Object.assign(new Error(), {
      status: statusCodes.BAD_REQUEST,
      message: error
    });
  });
};

exports.activateConfirm = async ctx => {
  try {
    const contactId = ctx.req.headers.contactid;
    const partnerId = ctx.req.headers.partnerid;
    const { draftId, secretCode } = ctx.request.body;

    const codeValidationFieldName = "secretCode";
    validate(
      { contactId, partnerId, draftId, secretCode },
      {
        contactId: `required|regex:${variables.idValidationRegex}`,
        partnerId: `required|regex:${variables.idValidationRegex}`,
        draftId: "required",
        [codeValidationFieldName]: "required|digits:6"
      }
    );

    const verifierResponse = await TOTP.main(
      {
        contactId,
        draftId,
        secretCode
      },
      variables.verifierArn
    );
    verifierResponse.accountId = verifierResponse.virtualCardId;

    ctx.request.body = {
      ...verifierResponse,
      virtualCardRoute: true
    };
    const response = await payment(ctx);
    ctx.response.ok(
      response,
      "Activation request is accepted successfully. Please pay by your card on next screen and please wait for payment confirmation."
    );
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};

exports.createInitiate = async ctx => {
  try {
    const contactId = ctx.req.headers.contactid;
    const partnerId = ctx.req.headers.partnerid;
    const {
      paymentChannel,
      cardCurrency,
      paymentProcessor = variables.paymentProcessor.APEXX,
      returnUrl,
      token
    } = ctx.request.body;

    const validationRules = {
      cardCurrency: `required|size:3`,
      contactId: `required|regex:${variables.idValidationRegex}`,
      partnerId: `required|regex:${variables.idValidationRegex}`,
      token: "required_if:token,",
      paymentProcessor: "required_if:paymentProcessor,",
      paymentChannel: "required",
      returnUrl: "required"
    };
    validate(
      {
        paymentChannel,
        contactId,
        partnerId,
        cardCurrency,
        returnUrl,
        paymentProcessor,
        token
      },
      validationRules
    );

    const userDetails = await User.getById(ctx.appCtx, contactId);
    if (variables.topupDisabledCountries.includes(userDetails.countryCode)) {
      throw Object.assign(new Error(), {
        status: statusCodes.FORBIDDEN,
        error: {
          code: 40304
        }
      });
    }

    const subscriptionDetails = await DDB.getUserSubscription(
      ctx.appCtx,
      contactId
    );

    if (subscriptionDetails.statusText.toLowerCase() !== "active") {
      throw Object.assign(new Error(), {
        status: statusCodes.BAD_REQUEST,
        error: {
          code: 40066
        }
      });
    }

    const kycDetails = await KYC.getKycByContactId(ctx.appCtx, {
      contactId,
      partnerId
    });
    if (String(kycDetails.overallStatus).toLowerCase() !== "approved") {
      throw Object.assign(new Error(), {
        status: statusCodes.BAD_REQUEST,
        error: {
          code: 40067
        }
      });
    }

    const [planDetails, virtualAccountList] = await Promise.all([
      DDB.getPlanById(ctx.appCtx, subscriptionDetails.planId),
      virtualCardList(ctx.appCtx, { contactId, partnerId })
    ]);
    const virtualCardLimit =
      planDetails.currencies.virtualCard.activeVirtualCardCount;
    const virtualCardEnabled = planDetails.currencies.virtualCard.enabled;
    if (virtualAccountList.length >= virtualCardLimit) {
      throw Object.assign(new Error(), {
        status: statusCodes.BAD_REQUEST,
        error: {
          code: 40068
        }
      });
    }

    if (!virtualCardEnabled.includes(cardCurrency)) {
      throw Object.assign(new Error(), {
        status: statusCodes.BAD_REQUEST,
        error: {
          code: 40069
        }
      });
    }

    const planCurrency = planDetails.currencyISO;
    const [cardConfig = {}] =
      planDetails.currencies.virtualCard.config[cardCurrency].list;
    const { cost: amount } = cardConfig;

    const response = await getConfirmToken(
      ctx,
      variables.drafterTypes.FIAT_VIRTUAL_CARD_CREATE_PAYMENT_INIT,
      {
        cardCurrency,
        planCurrency,
        amount,
        planId: subscriptionDetails.planId,
        paymentChannel,
        returnUrl,
        paymentProcessor,
        token
      }
    );

    ctx.response.ok(
      {
        draftId: response.draftId,
        confirmToken: response.confirmToken
      },
      "Card create request is initiated successfully"
    );
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};

exports.createConfirm = async ctx => {
  try {
    const partnerId = ctx.req.headers.partnerid;
    const contactId = ctx.req.headers.contactid;
    const codeValidationFieldName = "secretCode";
    const { secretCode, draftId } = ctx.request.body;
    validate(
      { draftId, secretCode, contactId, partnerId },
      {
        partnerId: `required|regex:${variables.idValidationRegex}`,
        contactId: `required|regex:${variables.idValidationRegex}`,
        [codeValidationFieldName]: "required|digits:6",
        draftId: "required"
      }
    );
    const verifierResponse = await TOTP.main(
      {
        draftId,
        secretCode,
        contactId
      },
      variables.verifierArn
    );
    ctx.request.body = {
      planId: verifierResponse.planId,
      paymentReference: verifierResponse.paymentProcessor,
      paymentType: variables.paymentTypes.CREATE_VIRTUAL_CARD,
      returnUrl: verifierResponse.returnUrl,
      accountCurrency: variables.defaultVirtualCardPaymentCurrency,
      virtualCardCurrency: verifierResponse.cardCurrency,
      debitAmount: verifierResponse.amount,
      paymentChannel: verifierResponse.paymentChannel,
      token: verifierResponse.token,
      additionalVirtualCardRoute: true
    };
    const response = await createPaymentV2(ctx);
    ctx.response.ok(
      response,
      "Card create request is accepted successfully. Please pay by your card on next screen and please wait for payment confirmation."
    );
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};
