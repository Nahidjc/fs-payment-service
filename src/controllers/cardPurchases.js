const { errorResponseHandler, statusCodes, validate } = require("au-helpers");
const cardPurchaseUtility = require("../utilities/cardPurchase");
const variables = require("../variables/index");
const TOTP = require("../models/TOTP");
const helpers = require("../helpers");
const DDB = require("../models/DDB");
const CRM = require("../models/CRM");
const Account = require("../models/Account");
const User = require("../models/User");
const CryptoModel = require("../models/Crypto");
const SubscriptionModel = require("../models/Subscription");
const CardModel = require("../models/Card");
const apexxPaymentProcessors = require("../utilities/apexxPaymentProcessors");
const stripePaymentProcessors = require("../utilities/stripePaymentProcessors");
const uuid = require("uuid/v4");
const { removedFalsyAttribute } = require("au-helpers").objectHelpers;

exports.paymentDraft = async ctx => {
  try {
    const { contactid: contactId, partnerid: partnerId } = ctx.req.headers;
    const {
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
        productRef,
        cardDesign,
        shipping,
        preferredCardCurrency,
        discountCode
      },
      {
        contactId: "required|uuid-regex-rule",
        partnerId: "required|uuid-regex-rule",
        productRef: "required_if:productRef,",
        cardDesign: "required_if:cardDesign,",
        shipping: "required_with_all:productRef,cardDesign",
        preferredCardCurrency: "required_with_all:productRef,cardDesign",
        discountCode: "required_if:discountCode,"
      }
    );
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
    const response = await cardPurchaseUtility.calculatePaymentAmount(
      ctx.appCtx,
      {
        contactId,
        partnerId,
        planId: userSubscription.planId,
        productRef,
        cardDesign,
        shipping,
        preferredCardCurrency,
        discountCode
      }
    );
    ctx.response.ok(response, "Card purchase draft created successfully.");
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};

exports.privatePaymentDraft = async ctx => {
  try {
    const { contactid: contactId, partnerid: partnerId } = ctx.req.headers;
    const {
      preferredCardCurrency,
      discountCode,
      productRef,
      cardDesign,
      shipping
    } = ctx.request.body;
    validate(
      {
        contactId,
        partnerId,
        discountCode,
        productRef,
        cardDesign,
        shipping,
        preferredCardCurrency
      },
      {
        contactId: "required|uuid-regex-rule",
        partnerId: "required|uuid-regex-rule",
        productRef: "required_if:productRef,",
        cardDesign: "required_if:cardDesign,",
        shipping: "required_with_all:productRef,cardDesign",
        preferredCardCurrency: "required_with_all:productRef,cardDesign",
        discountCode: "required_if:discountCode,"
      }
    );
    const subscription = await DDB.getUserSubscription(ctx.appCtx, contactId);
    if (subscription.statusText.toLowerCase() !== "active") {
      throw Object.assign(new Error(), {
        status: statusCodes.BAD_REQUEST,
        error: {
          code: 40066
        }
      });
    }
    const response = await cardPurchaseUtility.calculatePaymentAmount(
      ctx.appCtx,
      {
        contactId,
        partnerId,
        planId: subscription.planId,
        productRef,
        cardDesign,
        shipping,
        preferredCardCurrency,
        discountCode
      }
    );
    ctx.response.ok(response, "Card purchase draft created successfully.");
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};
const preparePreferredCardCurrency = (type, preferredCardCurrency) =>
  type === variables.cardPurchaseActionTypes.CARD_CREATE
    ? preferredCardCurrency
    : undefined;

const validateCardPurchase = (paymentType, cardList = []) => {
  if (
    paymentType === variables.cardPurchaseActionTypes.CARD_CREATE &&
    cardList.length
  ) {
    throw Object.assign(new Error(), {
      status: statusCodes.BAD_REQUEST,
      error: {
        code: 40094
      }
    });
  }
  if (
    paymentType === variables.cardPurchaseActionTypes.CARD_UPGRADE &&
    !cardList.length
  ) {
    throw Object.assign(new Error(), {
      status: statusCodes.BAD_REQUEST,
      error: {
        code: 40095
      }
    });
  }
};

exports.initiate = async ctx => {
  try {
    const { contactid: contactId, partnerid: partnerId } = ctx.req.headers;
    const {
      paymentType,
      paymentChannel,
      paymentProcessor = variables.paymentProcessor.APEXX,
      productRef,
      cardDesign,
      shipping,
      discountCode,
      token
    } = ctx.request.body;
    let preferredCardCurrency = ctx.request.body.preferredCardCurrency;
    const validationRules = {
      paymentType: `required|in:${Object.keys(variables.cardPurchaseActionTypes)}`,
      preferredCardCurrency: `required_if:paymentType,${variables.cardPurchaseActionTypes.CARD_CREATE}|size:3`,
      contactId: "required|uuid-regex-rule",
      partnerId: "required|uuid-regex-rule",
      paymentChannel: "required",
      productRef: "required",
      cardDesign: "required",
      shipping: "required_with_all:productRef,cardDesign",
      discountCode: "required_if:discountCode,",
      token: "required_if:token,"
    };
    validate(
      {
        paymentType,
        paymentChannel,
        contactId,
        partnerId,
        preferredCardCurrency,
        productRef,
        cardDesign,
        shipping,
        discountCode,
        token
      },
      validationRules
    );
    await cardPurchaseUtility.validateCardPurchaseEnabled(
      ctx.appCtx,
      partnerId,
      paymentType
    );

    const cardList = await Account.getCardList(ctx.appCtx, {
      contactId,
      partnerId
    });
    validateCardPurchase(paymentType, cardList);

    const subscription = await DDB.getUserSubscription(ctx.appCtx, contactId);

    if (subscription.statusText.toLowerCase() !== "active") {
      throw Object.assign(new Error(), {
        status: statusCodes.BAD_REQUEST,
        error: {
          code: 40066
        }
      });
    }
    if (paymentType === variables.cardPurchaseActionTypes.CARD_UPGRADE) {
      const userDetails = await User.getById(ctx.appCtx, contactId);
      preferredCardCurrency = userDetails.preferredCardCurrency;
    }
    const { totalAmount, planCurrency, discountCodeDetails = {} } =
      await cardPurchaseUtility.calculatePaymentAmount(ctx.appCtx, {
        contactId,
        partnerId,
        planId: subscription.planId,
        productRef,
        cardDesign,
        shipping,
        preferredCardCurrency,
        discountCode
      });
    const response = await helpers.getConfirmToken(
      ctx,
      variables.drafterTypes.FIAT_CARD_PURCHASE_PAYMENT_CARD_INIT,
      removedFalsyAttribute({
        paymentType,
        preferredCardCurrency,
        planCurrency,
        purchaseAmount: totalAmount,
        planId: subscription.planId,
        paymentChannel,
        paymentProcessor,
        productRef,
        cardDesign,
        shipping,
        discountCode,
        discountCodeId: discountCodeDetails.discountCodeId,
        subscriptionId: subscription.id,
        token
      })
    );
    ctx.response.ok(
      {
        draftId: response.draftId,
        confirmToken: response.confirmToken
      },
      "Card purchase request is initiated successfully"
    );
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};

exports.confirm = async ctx => {
  try {
    const {
      contactid: contactId,
      partnerid: partnerId,
      "content-type": contentType,
      "user-agent": userAgent,
      "accept-language": acceptLanguage,
      accept: acceptBrowser
    } = ctx.req.headers;
    const { secretCode, draftId } = ctx.request.body;
    const { origin } = ctx.req.headers || ctx.request.body;
    const codeValidationFieldName = "secretCode";
    validate(
      { contactId, partnerId, draftId, secretCode },
      {
        contactId: "required|uuid-regex-rule",
        partnerId: "required|uuid-regex-rule",
        [codeValidationFieldName]: "required|digits:6",
        draftId: "required"
      }
    );
    const {
      paymentType,
      preferredCardCurrency,
      planCurrency,
      purchaseAmount,
      planId,
      paymentChannel,
      paymentProcessor,
      productRef,
      cardDesign,
      shipping,
      discountCode,
      discountCodeId,
      subscriptionId,
      token
    } = await TOTP.main(
      {
        contactId,
        draftId,
        secretCode
      },
      variables.verifierArn
    );
    const preferredCardCurrencyByType = preparePreferredCardCurrency(
      paymentType,
      preferredCardCurrency
    );
    let response;
    if (purchaseAmount === 0) {
      response = await cardPurchaseUtility.handlePurchaseProcess(ctx.appCtx, {
        contactId,
        partnerId,
        planId,
        discountCode,
        preferredCardCurrency: preferredCardCurrencyByType,
        productRef,
        cardDesign,
        shipping,
        subscriptionId
      });
    } else {
      const processor = await CRM.getPaymentProcessors(
        ctx.appCtx,
        partnerId,
        variables.paymentProcessorTransactionTypes.SUBSCRIPTION,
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
      const transactionId = uuid();
      const transactionType = paymentType === variables.cardPurchaseActionTypes.CARD_CREATE
        ? variables.paymentProcessorTransactionTypes.CREATE_CARD
        : variables.paymentProcessorTransactionTypes.UPGRADE_CARD;

      if (paymentProcessor === variables.paymentProcessor.STRIPE) {
        response = await stripePaymentProcessors.createCardPayment(ctx.appCtx, {
          contactId,
          partnerId,
          token,
          subscriptionId,
          amount: purchaseAmount,
          planId,
          currency: planCurrency,
          transactionId,
          transactionType,
          processor,
          preferredCardCurrency: preferredCardCurrencyByType,
          discountCode,
          discountCodeId,
          productRef,
          cardDesign,
          shipping
        });
      } else {
        const dmParameters = {
          contentType,
          userAgent,
          acceptLanguage,
          acceptBrowser
        };
        response = await apexxPaymentProcessors.createCardPayment(ctx.appCtx, {
          contactId,
          partnerId,
          subscriptionId,
          amount: purchaseAmount,
          planId,
          currency: planCurrency,
          transactionId,
          transactionType,
          processor,
          preferredCardCurrency: preferredCardCurrencyByType,
          discountCode,
          discountCodeId,
          productRef,
          cardDesign,
          shipping,
          origin,
          dmParameters,
          ipAddress: ctx.appCtx.ip
        });
      }
    }
    ctx.response.ok(response, "Card purchase request is successful");
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};

exports.initiateByCrypto = async ctx => {
  try {
    const { contactid: contactId, partnerid: partnerId } = ctx.req.headers;
    const {
      walletId,
      productRef,
      cardDesign,
      shipping,
      discountCode,
      paymentType
    } = ctx.request.body;
    let preferredCardCurrency = ctx.request.body.preferredCardCurrency;

    validate(
      {
        contactId,
        partnerId,
        cardDesign,
        productRef,
        shipping,
        discountCode,
        walletId,
        preferredCardCurrency,
        paymentType
      },
      {
        contactId: `required|uuid-regex-rule`,
        partnerId: `required|uuid-regex-rule`,
        cardDesign: `required`,
        productRef: `required`,
        shipping: `required`,
        discountCode: "required_if:discountCode,",
        walletId: `required|uuid-regex-rule`,
        preferredCardCurrency: `required_if:paymentType,${variables.cardPurchaseActionTypes.CARD_CREATE}`,
        paymentType: `required|in:${Object.values(
          variables.cardPurchaseActionTypes
        )}`
      }
    );

    await cardPurchaseUtility.validateCardPurchaseEnabled(
      ctx.appCtx,
      partnerId,
      paymentType
    );

    const reference =
      paymentType === variables.cardPurchaseActionTypes.CARD_CREATE
        ? variables.cardPurchasePaymentReference.CARD_CREATE
        : variables.cardPurchasePaymentReference.CARD_UPGRADE;

    const subscription = await DDB.getUserSubscription(ctx.appCtx, contactId);
    if (subscription.statusText.toLowerCase() !== "active") {
      throw Object.assign(new Error(), {
        status: statusCodes.BAD_REQUEST,
        error: {
          code: 40066
        }
      });
    }

    const cardList = await Account.getCardList(ctx.appCtx, {
      contactId,
      partnerId
    });
    validateCardPurchase(paymentType, cardList);

    let cryptoPaymentType = variables.cardPurchaseActionTypes.CARD_PURCHASE,
      cryptoBeneficiaryType = variables.cryptoBeneficiaryTypes.CARD_PURCHASE;
    if (paymentType === variables.cardPurchaseActionTypes.CARD_UPGRADE) {
      const userDetails = await User.getById(ctx.appCtx, contactId);
      preferredCardCurrency = userDetails.preferredCardCurrency;
      cryptoPaymentType = variables.cardPurchaseActionTypes.CARD_UPGRADE;
      cryptoBeneficiaryType = variables.cryptoBeneficiaryTypes.CARD_UPGRADE;
    }

    const { totalAmount, planCurrency } =
      await cardPurchaseUtility.calculatePaymentAmount(ctx.appCtx, {
        contactId,
        partnerId,
        planId: subscription.planId,
        productRef,
        cardDesign,
        shipping,
        preferredCardCurrency,
        discountCode
      });

    const cryptoPaymentDraft = await CryptoModel.cryptoDebitDraft(ctx.appCtx, {
      contactId,
      partnerId,
      walletId,
      fiatAmount: totalAmount,
      fiatCurrency: planCurrency,
      beneficiary: `${preferredCardCurrency} ${cryptoBeneficiaryType}`,
      reference,
      type: cryptoPaymentType
    });

    const cardPurchaseDrafterRequest = {
      walletId,
      subscriptionId: subscription.id,
      planId: subscription.planId,
      productRef,
      cardDesign,
      shipping,
      discountCode,
      amount: totalAmount,
      preferredCardCurrency,
      paymentType,
      cryptoPaymentDraft
    };
    const drafterResponse = await helpers.getConfirmToken(
      ctx,
      variables.drafterTypes.FIAT_CARD_PURCHASE_PAYMENT_CRYPTO_INIT,
      removedFalsyAttribute(cardPurchaseDrafterRequest)
    );

    ctx.response.ok(
      {
        draftId: drafterResponse.draftId,
        confirmToken: drafterResponse.confirmToken,
        cryptoPaymentDraft
      },
      "Card Purchase Payment Initiate Success"
    );
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};

exports.confirmByCrypto = async ctx => {
  try {
    const { contactid: contactId, partnerid: partnerId } = ctx.req.headers;
    const { draftId, secretCode } = ctx.request.body;

    const codeValidationFieldName = "secretCode";
    validate(
      { contactId, partnerId, secretCode, draftId },
      {
        contactId: `required|uuid-regex-rule`,
        partnerId: `required|uuid-regex-rule`,
        [codeValidationFieldName]: "required|digits:6",
        draftId: "required"
      }
    );

    const {
      walletId,
      subscriptionId,
      planId,
      productRef,
      cardDesign,
      shipping,
      discountCode,
      preferredCardCurrency,
      paymentType,
      cryptoPaymentDraft
    } = await TOTP.main(
      {
        contactId,
        draftId,
        secretCode
      },
      variables.verifierArn
    );
    let discountCodeValue,
      cardPurchaseEvent = variables.subscriptionEvents.UPGRADE_CARD;
    if (discountCode) {
      const discountCodeDetails = await SubscriptionModel.searchCardPurchaseDiscountCode(
        ctx.appCtx,
        { contactId, partnerId, discountCode, planId }
      );
      discountCodeValue = discountCodeDetails.value;
      await SubscriptionModel.handleUsedDiscountCode(ctx.appCtx, {
        contactId,
        partnerId,
        discountCode,
        planId: discountCodeDetails.planId,
        discountCodeDetails
      });
    }

    const cryptoDebit = await CryptoModel.cryptoDebit(ctx.appCtx, {
      contactId,
      partnerId,
      id: cryptoPaymentDraft.id
    });
    if (
      cryptoDebit.status !== variables.cryptoDebitStatuses.DEBITED
    ) {
      throw Object.assign(new Error(), {
        status: statusCodes.BAD_REQUEST,
        error: {
          code: 40084
        }
      });
    }
    if (paymentType === variables.cardPurchaseActionTypes.CARD_CREATE) {
      await User.updateUser(ctx.appCtx, {
        contactId,
        partnerId,
        preferredCardCurrency
      });
      cardPurchaseEvent = variables.subscriptionEvents.CREATE_CARD;
    }

    await CardModel.privateCreateCard(ctx.appCtx, {
      contactId,
      partnerId,
      productRef,
      cardDesign,
      shipping
    });

    await SubscriptionModel.updateCardDetailsInUserSubscription(ctx.appCtx, {
      contactId,
      partnerId,
      subscriptionId,
      productRef,
      cardDesign
    });

    await SubscriptionModel.createHistoryRecord(ctx.appCtx, {
      contactId,
      partnerId,
      subscriptionId,
      planId,
      productRef,
      cardDesign,
      shipping,
      event: cardPurchaseEvent,
      paymentAccount: walletId,
      paymentMethod: variables.cardPurchasePaymentMethods.CRYPTO,
      discountCodeValue,
      paymentDate: new Date().toISOString()
    });
    ctx.response.ok({}, "Card purchase request confirmed");
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};
