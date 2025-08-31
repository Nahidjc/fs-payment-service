"use strict";
const { errorResponseHandler, validate, statusCodes } = require("au-helpers");
const variables = require("../variables");
const crmModel = require("../models/CRM");
const DDB = require("../models/DDB");
const { getById } = require("../models/User");
const uuidV4 = require("uuid/v4");
const { reSubscriptionPayment: reSubscriptionPaymentByStripe } = require("../utilities/stripePaymentProcessors");
const { reSubscriptionPayment: reSubscriptionPaymentByApexx } =require("../utilities/apexxPaymentProcessors");

const getPaymentProcessorType = paymentType =>
  paymentType === variables.paymentTypes.SUBSCRIPTION_UPGRADE ||
  paymentType === variables.paymentTypes.CREATE_CARD ||
  paymentType === variables.paymentProcessorTransactionTypes.RE_SUBSCRIPTION
    ? variables.paymentProcessorTransactionTypes.SUBSCRIPTION
    : variables.paymentProcessorTransactionTypes[paymentType];

exports.paymentByCard = async ctx => {
  try {
    const {
      contactid: contactId,
      partnerid: partnerId,
      origin,
      "content-type": contentType,
      "user-agent": userAgent,
      "accept-language": acceptLanguage,
      "accept": acceptBrowser
    } = ctx.req.headers;
    const { paymentReference, token, tokenId } = ctx.request.body;
    validate(
      {
        contactId,
        partnerId,
        paymentReference
      },
      {
        contactId:
          "required|regex:/^[A-Z0-9]{8}-([A-Z0-9]{4}-){3}[A-Z0-9]{12}$/i",
        partnerId:
          "required|regex:/^[A-Z0-9]{8}-([A-Z0-9]{4}-){3}[A-Z0-9]{12}$/i",
        paymentReference: "required"
      }
    );

    const userDetails = await getById(ctx.appCtx, contactId);
    if (String(userDetails.userStatus).toUpperCase() !== "ACTIVE") {
      throw Object.assign(new Error(), {
        status: statusCodes.FORBIDDEN,
        error: {
          code: 40301
        }
      });
    }

    const userSubscription = await DDB.getUserSubscription(
      ctx.appCtx,
      contactId
    );
    if (!Object.keys(userSubscription).length) {
      throw Object.assign(new Error(), {
        status: statusCodes.NOT_FOUND,
        error: {
          code: 40415
        }
      });
    }

    const paymentType = variables.paymentProcessorTransactionTypes.RE_SUBSCRIPTION;
    const paymentChannel = variables.paymentProcessorChannels.CARD;
    const paymentProcessorTransactionType = getPaymentProcessorType(paymentType);

    const paymentProcessor = await crmModel.getPaymentProcessors(
      ctx.appCtx,
      partnerId,
      paymentProcessorTransactionType,
      paymentChannel,
      paymentReference
    );
    if (!paymentProcessor.paymentProcessorId) {
      throw Object.assign(new Error(), {
        status: statusCodes.NOT_FOUND,
        error: {
          code: 40411
        }
      });
    }

    const { recurringFee, currencyISO } = await DDB.getPlanById(ctx.appCtx, userSubscription.planId);

    let response;
    if (
      String(paymentProcessor.paymentProcessor).toUpperCase() ===
      variables.paymentProcessor.STRIPE
    ) {
      response = await reSubscriptionPaymentByStripe(ctx.appCtx, {
        contactId,
        partnerId,
        transactionId: uuidV4(),
        planId: userSubscription.planId,
        token,
        tokenId,
        processor: paymentProcessor,
        amount: recurringFee,
        currency: currencyISO,
        paymentType,
        userDetails
      });
    } else {
      const dmParameters = {
        contentType,
        userAgent,
        acceptLanguage,
        acceptBrowser
      };
      response = await reSubscriptionPaymentByApexx(ctx.appCtx, {
        contactId,
        partnerId,
        amount: recurringFee,
        currency: currencyISO,
        transactionId: uuidV4(),
        planId: userSubscription.planId,
        paymentType,
        paymentProcessor,
        origin,
        dmParameters,
        ipAddress: ctx.appCtx.ip,
        countryCode: userDetails.countryCode
      });
    }
    ctx.response.ok(response, "Recurring payment created");
  } catch (error) {
      errorResponseHandler(ctx, error);
  }
};