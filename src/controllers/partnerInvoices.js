const { validate, errorResponseHandler, statusCodes, stringifySafe } = require("au-helpers");
const variables = require("../variables");
const CRM = require("../models/CRM");
const Fx = require("../models/Fx");
const DDB = require("../models/DDB");
const uuid = require("uuid/v4");
const { getInvoiceNumber } = require("../helpers/invoiceNumber");
const {
  partnerInvoicePayment: partnerInvoicePaymentStripe
} = require("../utilities/stripePaymentProcessors");
const PartnerInvoice = require("../models/PartnerInvoice");
const AccountModel = require("../models/Account");
const SQS = require("../models/SQS");

const getInvoiceResponse = invoiceDetails => {
  return {
    invoiceId: invoiceDetails.invoiceId,
    reference: invoiceDetails.reference,
    firstName: invoiceDetails.firstName,
    lastName: invoiceDetails.lastName,
    amount: invoiceDetails.amount,
    address: invoiceDetails.address,
    city: invoiceDetails.city,
    mobileNumber: invoiceDetails.mobileNumber,
    emailAddress: invoiceDetails.emailAddress,
    countryCode: invoiceDetails.countryCode,
    invoiceUrl: invoiceDetails.invoiceUrl,
    webhookUrl: invoiceDetails.webhookUrl,
    postCode: invoiceDetails.postCode,
    currency: invoiceDetails.currency,
    invoiceStatus: invoiceDetails.invoiceStatus,
    expiryDateTime: invoiceDetails.expiryDateTime,
    createdAt: invoiceDetails.createdAt,
    paymentDateTime: invoiceDetails.paymentDateTime,
    settlementDateTime: invoiceDetails.settlementDateTime,
    purpose: invoiceDetails.purpose
  };
};

const handleExpiredInvoice = (appCtx, invoiceResponse) => {
  let invoiceStatus = invoiceResponse.invoiceStatus;
  if (
    String(invoiceResponse.invoiceStatus).toUpperCase() ===
      variables.invoiceStatus.PENDING &&
    new Date() > new Date(invoiceResponse.expiryDateTime)
  ) {
    invoiceStatus = variables.invoiceStatus.EXPIRED;
    SQS.expirePartnerInvoice(appCtx, { invoiceId: invoiceResponse.invoiceId });
  }
  return invoiceStatus;
};

exports.getPublicInvoice = async ctx => {
  try {
    const invoiceId = ctx.params.invoiceId;
    validate({ invoiceId }, { invoiceId: "required|uuid-regex-rule" });
    const invoiceDetails = await CRM.getInvoiceDetails(ctx.appCtx, invoiceId);
    const response = getInvoiceResponse(invoiceDetails);
    const invoiceStatus = handleExpiredInvoice(ctx.appCtx, response);
    ctx.response.ok(
      { ...response, invoiceStatus },
      "Invoice details fetched successfully"
    );
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};

exports.getPartnerInvoice = async ctx => {
  try {
    const invoiceId = ctx.params.id;
    const { partnerid: partnerId, partnercontactid: partnerContactId } =
      ctx.request.header;
    validate(
      { invoiceId, partnerId, partnerContactId },
      {
        invoiceId: "required|uuid-regex-rule",
        partnerId: "required|uuid-regex-rule",
        partnerContactId: "required|uuid-regex-rule"
      }
    );

    if (!variables.partnerPaymentConfigurations[partnerId]) {
      throw Object.assign(new Error(), {
        status: statusCodes.FORBIDDEN,
        error: {
          code: 40305
        }
      });
    }
    const invoiceDetails = await CRM.getInvoiceDetails(ctx.appCtx, invoiceId);
    if (invoiceDetails.partnerId !== partnerId) {
      throw Object.assign(new Error(), {
        status: statusCodes.FORBIDDEN,
        error: {
          code: 40305
        }
      });
    }
    const response = getInvoiceResponse(invoiceDetails);

    const invoiceStatus = handleExpiredInvoice(ctx.appCtx, response);

    ctx.response.ok(
      { ...response, invoiceStatus },
      "Invoice details fetched successfully"
    );
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};

exports.create = async ctx => {
  try {
    const { partnerid: partnerId, partnercontactid: partnerContactId } =
      ctx.request.header;
    const {
      firstName,
      lastName,
      postCode,
      city,
      address,
      countryCode,
      emailAddress,
      mobileNumber,
      currency,
      amount,
      expiryDateTime,
      webhookUrl,
      purpose
    } = ctx.request.body;

    validate(
      {
        partnerId,
        partnerContactId,
        firstName,
        lastName,
        postCode,
        address,
        city,
        countryCode,
        emailAddress,
        mobileNumber,
        currency,
        amount,
        webhookUrl,
        expiryDateTime,
        purpose
      },
      {
        partnerId: "required|uuid-regex-rule",
        partnerContactId: "required|uuid-regex-rule",
        firstName: "required|max:50|names-regex-rule",
        lastName: "required|max:50|names-regex-rule",
        postCode:
          "required|max:20|regex:/^[a-zA-Z0-9]+(?!.*([ -])\\1)[a-zA-Z0-9 -]+[a-zA-Z0-9]+$/i",
        address: "required|max:250|address-rule",
        city: "required|max:80",
        countryCode: "required|regex:/^[A-Z]{2}$",
        emailAddress: "required|email|max:100",
        mobileNumber: "required|regex:/^\\+[1-9]\\d{0,14}$",
        currency: `required|in:${variables.invoiceCurrencies}`,
        amount: "required|numeric|min:10",
        webhookUrl: "required_if:webhookUrl,|is_valid_url",
        expiryDateTime:
          "required_if:expiryDateTime,|is_iso_date_time|is_later_date_time",
        purpose: "required_if:purpose,|string|max:140"  
      },
      {
        "required_if": "The :attribute value is required if field is provided"
      }
    );

    if (!variables.partnerPaymentConfigurations[partnerId]) {
      throw Object.assign(new Error(), {
        status: statusCodes.FORBIDDEN,
        error: {
          code: 40305
        }
      });
    }

    const partnerDetails = await DDB.getPartnerById(ctx.appCtx, partnerId);
    if (!partnerDetails.partnerId) {
      throw Object.assign(new Error(), {
        status: statusCodes.NOT_FOUND,
        error: {
          code: 40402
        }
      });
    }

    if (
      String(partnerDetails.regulatedEntity).toUpperCase() ===
        variables.regulatedEntity.NVAYO &&
      countryCode === "US"
    ) {
      throw Object.assign(new Error(), {
        status: statusCodes.BAD_REQUEST,
        error: {
          code: 40027
        }
      });
    }

    if (
      String(partnerDetails.regulatedEntity).toUpperCase() ===
        variables.regulatedEntity.COINX &&
      countryCode !== "US"
    ) {
      throw Object.assign(new Error(), {
        status: statusCodes.BAD_REQUEST,
        error: {
          code: 40028
        }
      });
    }

    const partnerWallets = await AccountModel.getWalletList(
      ctx.appCtx,
      partnerContactId,
      partnerId
    );

    const [partnerWallet = {}] = partnerWallets.filter(
      wallet => String(wallet.currencyCode).toUpperCase() === currency
    );

    if (!partnerWallet.accountId) {
      throw Object.assign(new Error(), {
        status: statusCodes.BAD_REQUEST,
        error: {
          code: 400104
        }
      });
    }

    const currencyId = await DDB.getCurrencyId(ctx.appCtx, currency);
    const country = await DDB.getCountryByISO2(ctx.appCtx, countryCode);
    const invoiceId = uuid();
    const invoiceNumber = getInvoiceNumber(partnerId);
    const invoiceUrl = `${variables.partnerPaymentConfigurations[partnerId].partnerInvoicePortal}/external/invoice-payment/${invoiceId}`;
    const defaultExpiryDateTime = new Date(
      new Date().setHours(new Date().getHours() + 48)
    ).toISOString();
    const invoiceData = {
      invoiceId,
      invoiceNumber: invoiceNumber,
      partnerId,
      partnerContactId,
      reference: invoiceNumber,
      firstName,
      lastName,
      postCode,
      address,
      city,
      countryCode,
      countryId: country.id,
      emailAddress,
      mobileNumber,
      currency,
      currencyId,
      amount,
      expiryDateTime: expiryDateTime || defaultExpiryDateTime,
      invoiceStatus: variables.invoiceStatus.PENDING,
      invoiceUrl,
      partnerWebhookUrl: webhookUrl,
      purpose
    };

    await CRM.createPartnerInvoice(ctx.appCtx, invoiceData);

    ctx.response.ok(
      {
        invoiceId,
        reference: invoiceData.reference,
        expiryDateTime: expiryDateTime || defaultExpiryDateTime,
        invoiceUrl: invoiceData.invoiceUrl
      },
      "Invoice successfully created"
    );
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};

exports.partnerInvoicePaymentDraft = async ctx => {
  try {
    const { invoiceId, paymentCurrency } = ctx.request.body;

    validate(
      { invoiceId, paymentCurrency },
      {
        invoiceId: "required|uuid-regex-rule",
        paymentCurrency: `required|in:${variables.invoicePaymentCurrencies}`
      }
    );

    const invoiceDetails = await CRM.getInvoiceDetails(ctx.appCtx, invoiceId);

    if (!invoiceDetails.invoiceId) {
      throw Object.assign(new Error(), {
        status: statusCodes.NOT_FOUND,
        error: {
          code: 40420
        }
      });
    }

    if (
      String(invoiceDetails.invoiceStatus).toUpperCase() !==
      variables.invoiceStatus.PENDING
    ) {
      throw Object.assign(new Error(), {
        status: statusCodes.BAD_REQUEST,
        error: {
          code: 400101
        }
      });
    }

    if (new Date() > new Date(invoiceDetails.expiryDateTime)) {
      throw Object.assign(new Error(), {
        status: statusCodes.BAD_REQUEST,
        error: {
          code: 400102
        }
      });
    }

    let paymentAmount = invoiceDetails.amount,
      rate = 1,
      fee = 0; //TODO: Will calculte upon fee structure
    if (invoiceDetails.currency !== paymentCurrency) {
      const fxRate = await Fx.privateMoneycorpRateWithoutFee(
        ctx.appCtx,
        invoiceDetails.currency,
        paymentCurrency
      );
      rate = fxRate.rate;
      paymentAmount = parseFloat(
        Number(invoiceDetails.amount * fxRate.rate).toFixed(
          variables.toFixedDecimalDigit
        )
      );
    }

    const paymentDraft = {
      invoiceId,
      invoiceAmount: invoiceDetails.amount,
      invoiceCurrency: invoiceDetails.currency,
      paymentAmount,
      paymentCurrency,
      rate,
      fee,
      totalPaymentAmount: paymentAmount
    };

    ctx.response.ok(paymentDraft, "Invoice payment draft created successfully");
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};

exports.partnerInvoiceCardPayment = async ctx => {
  try {
    const { invoiceId, token } = ctx.request.body;

    validate(
      { invoiceId },
      {
        invoiceId: "required|uuid-regex-rule"
      }
    );

    const invoiceDetails = await CRM.getInvoiceDetails(ctx.appCtx, invoiceId);

    if (!invoiceDetails.invoiceId) {
      throw Object.assign(new Error(), {
        status: statusCodes.NOT_FOUND,
        error: {
          code: 40420
        }
      });
    }

    if (
      String(invoiceDetails.invoiceStatus).toUpperCase() !==
      variables.invoiceStatus.PENDING
    ) {
      throw Object.assign(new Error(), {
        status: statusCodes.BAD_REQUEST,
        error: {
          code: 400101
        }
      });
    }

    if (new Date() > new Date(invoiceDetails.expiryDateTime)) {
      throw Object.assign(new Error(), {
        status: statusCodes.BAD_REQUEST,
        error: {
          code: 400102
        }
      });
    }

    let paymentProcessor = variables.paymentProcessor.APEXX;
    if (
      variables.invoicePaymentStripeAllowedNvayoPartners.includes(
        invoiceDetails.partnerId
      ) ||
      String(invoiceDetails.countryCode).toUpperCase() === "US"
    ) {
      paymentProcessor = variables.paymentProcessor.STRIPE;
    }
    const processor = await CRM.getPaymentProcessors(
      ctx.appCtx,
      invoiceDetails.partnerId,
      variables.paymentTypes.SUBSCRIPTION,
      variables.paymentProcessorChannels.CARD,
      paymentProcessor
    );

    let response;
    if (
      String(processor.paymentProcessor).toUpperCase() ===
      variables.paymentProcessor.STRIPE
    ) {
      response = await partnerInvoicePaymentStripe(ctx.appCtx, {
        partnerId: invoiceDetails.partnerId,
        invoiceId: invoiceDetails.invoiceId,
        token: token,
        currency: invoiceDetails.currency,
        amount: invoiceDetails.amount,
        paymentType: variables.paymentTypes.PARTNER_INVOICE,
        processor
      });
    } else {
      const message =
        "Temporarily, we are having technical difficulties. We'll update you when the service is back online.";

      throw Object.assign(new Error(), {
        status: statusCodes.FORBIDDEN,
        error: {
          message: message
        }
      });
    }

    ctx.response.ok(response, "Successfully requested for payment");
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};

exports.internalSendNotification = async ctx => {
  try {
    const { invoiceId } = ctx.request.body;
    validate(
      { invoiceId },
      { invoiceId: "required|uuid-regex-rule" }
    );
    const partnerInvoiceDetails = await CRM.getInvoiceDetails(ctx.appCtx, invoiceId);
    if (
      String(partnerInvoiceDetails.invoiceStatus).toUpperCase() ===
      variables.invoiceStatus.DEBITED
    ) {
      await PartnerInvoice.sendNotification(ctx, {
        ...partnerInvoiceDetails,
        updatedStatus: variables.invoiceStatus.DEBITED
      });
    } else {
      ctx.log.info(
        "Invoice is not in debited status",
        stringifySafe(partnerInvoiceDetails, null, variables.stringifySpace)
      );
    }
    ctx.response.ok({}, "Notification request has been sent successfully");
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};
