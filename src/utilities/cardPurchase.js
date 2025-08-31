"use strict";

const DDB = require("../models/DDB");
const subscriptionModel = require("../models/Subscription");
const helpers = require("../helpers");
const cardModel = require("../models/Card");
const userModel = require("../models/User");
const {
  cardPurchaseActionTypes,
  stringifySpace,
  paymentProcessorTransactionTypes
} = require("../variables");
const { stringifySafe, statusCodes } = require("au-helpers");

const getCardCost = ({
  productRef,
  cardDesign,
  cardConfigPlanDetails,
  preferredCardCurrency
}) => {
  let cost = 0;
  if (productRef && cardDesign) {
    const cardDetails =
      Object.keys(cardConfigPlanDetails.currencies.card.config).length &&
      cardConfigPlanDetails.currencies.card.config[preferredCardCurrency]
        ? cardConfigPlanDetails.currencies.card.config[preferredCardCurrency]
            .list
        : [];
    const [result = { cost: 0 }] = cardDetails.filter(
      card => card.productRef === productRef && card.cardDesign === cardDesign
    ).sort((a, b) => b.cost - a.cost);
    cost = result.cost;
  }
  return cost;
};

exports.getShippingCost = async (appCtx, shipping, partnerId, planCode) => {
  let cost = 0;
  if (shipping) {
    const shippingList = await DDB.getShippingList(appCtx, partnerId, planCode);
    const list = helpers.shippingListMapper(shippingList, planCode);
    const shippingData = list.find(element => element.provider === shipping);
    cost = shippingData ? shippingData.cost : 0;
  }
  return cost;
};

const getDiscountedAmounts = async (
  appCtx,
  { contactId, partnerId, totalAmount, discountCode, planId }
) => {
  const discountedValues = {
    discountedAmount: 0,
    totalAfterDiscount: totalAmount
  };
  if (discountCode) {
    const discountCodeDetails = await subscriptionModel.searchCardPurchaseDiscountCode(
      appCtx,
      {
        discountCode,
        planId,
        contactId,
        partnerId
      }
    );
    discountedValues.discountCodeDetails = discountCodeDetails;
    discountedValues.discountedAmount =
      discountCodeDetails.value > totalAmount
        ? totalAmount
        : discountCodeDetails.value;
    discountedValues.totalAfterDiscount =
      discountCodeDetails.value > totalAmount
        ? 0
        : totalAmount - discountCodeDetails.value;
  }
  return discountedValues;
};

exports.calculatePaymentAmount = async (
  appCtx,
  {
    contactId,
    partnerId,
    planId,
    productRef,
    cardDesign,
    shipping,
    preferredCardCurrency,
    discountCode
  }
) => {
  const planDetails = await DDB.getPlanById(appCtx, planId);
  const response = {
    totalAmount: 0,
    cardAmount: 0,
    shippingAmount: 0,
    discountedAmount: 0,
    planCurrency: planDetails.currencyISO,
    discountCodeDetails: {}
  };

  response.shippingAmount = await this.getShippingCost(
    appCtx,
    shipping,
    partnerId,
    planDetails.code
  );
  response.cardAmount = getCardCost({
    productRef,
    cardDesign,
    cardConfigPlanDetails: planDetails,
    preferredCardCurrency
  });
  response.totalAmount += response.cardAmount;
  const { discountedAmount, totalAfterDiscount, discountCodeDetails } =
    await getDiscountedAmounts(appCtx, {
      contactId,
      partnerId,
      totalAmount: response.totalAmount,
      discountCode,
      planId
    });
  response.discountCodeDetails = discountCodeDetails || {};
  response.discountedAmount = discountedAmount;
  response.totalAmount = totalAfterDiscount + response.shippingAmount;
  return response;
};

exports.handlePurchaseProcess = async (
  appCtx,
  {
    contactId,
    partnerId,
    planId,
    discountCode,
    preferredCardCurrency,
    productRef,
    cardDesign,
    shipping,
    subscriptionId,
    historyRequest = {}
  }
) => {
  let cardPurchaseEvent = paymentProcessorTransactionTypes.UPGRADE_CARD,
    discountCodeValue;
  if (preferredCardCurrency) {
    await userModel.updateUser(appCtx, {
      contactId,
      partnerId,
      preferredCardCurrency
    });
    cardPurchaseEvent = paymentProcessorTransactionTypes.CREATE_CARD;
  }
  await subscriptionModel.updateCardDetailsInUserSubscription(appCtx, {
    contactId,
    partnerId,
    subscriptionId,
    productRef,
    cardDesign
  });
  const response = await cardModel.privateCreateCard(appCtx, {
    contactId,
    partnerId,
    productRef,
    cardDesign,
    shipping
  });
  if (discountCode) {
    const discountCodeDetails = await subscriptionModel.searchCardPurchaseDiscountCode(
      appCtx,
      {
        discountCode,
        planId,
        contactId,
        partnerId
      }
    );
    discountCodeValue = discountCodeDetails.value;
    await subscriptionModel
      .handleUsedDiscountCode(appCtx, {
        contactId,
        partnerId,
        discountCode,
        planId: discountCodeDetails.planId,
        discountCodeDetails
      })
      .catch(error =>
        appCtx.log.error(stringifySafe(error, null, stringifySpace))
      );
  }
  await subscriptionModel.createHistoryRecord(appCtx, {
    ...historyRequest,
    contactId,
    partnerId,
    subscriptionId,
    planId,
    productRef,
    cardDesign,
    shipping,
    event: cardPurchaseEvent,
    discountCodeValue,
    paymentDate: new Date().toISOString()
  });
  return response;
};

exports.validateCardPurchaseEnabled = async (
  appCtx,
  partnerId,
  paymentType
) => {
  const { configuration = {} } = await DDB.getPartnerById(
    appCtx,
    partnerId
  );

  const serviceName =
    paymentType === cardPurchaseActionTypes.CARD_CREATE
      ? "purchaseCardCreate"
      : "purchaseCardUpgrade";

  if (
    configuration.features &&
    configuration.features.purchaseCard &&
    configuration.services &&
    configuration.services[serviceName]
  ) {
    return true;
  }
  throw Object.assign(new Error(), {
    status: statusCodes.FORBIDDEN,
    error: {
      code: 40303
    }
  });
};
