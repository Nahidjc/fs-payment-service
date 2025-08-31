const { statusCodes } = require("au-helpers");
const variables = require("../variables");
const TOTP = require("../models/TOTP");
const DDB = require("../models/DDB");

const idValidationRegex = "/^[A-Z0-9]{8}-([A-Z0-9]{4}-){3}[A-Z0-9]{12}$/i";
exports.diffMinutes = (dt2, dt1) => {
  var diff = (dt2.getTime() - dt1.getTime()) / 1000;
  diff /= 60;

  return Math.abs(Math.round(diff));
};

exports.getDaysInMonth = (month, year) => {
  return new Date(year, month, 1).getDate();
};

exports.getDate = (year, month, day) => {
  return new Date(`${year}-${month}-${day}`);
};

const convertArrayToObject = array => {
  const obj = {};
  array.forEach((element, index) => {
    obj[`${index}`] = element;
  });
  return obj;
};

const getFirstKeyValuesFromObject = object => Object.values(object)[0];

const shippingValueMapper = shippingValue => {
  return {
    provider: shippingValue.provider,
    cost: shippingValue.cost,
    currency: shippingValue.currencyCode,
    ...(shippingValue.cardCarrier && {
      cardCarrier: shippingValue.cardCarrier,
    })
  };
};

const getShippingHashMap = shippingList => {
  const shippingHashMap = new Map();
  for (const shippingValue of shippingList) {
    const mappedShippingValue = shippingValueMapper(shippingValue);
    shippingHashMap.has(shippingValue.planCode)
      ? shippingHashMap.get(shippingValue.planCode).push(mappedShippingValue)
      : shippingHashMap.set(shippingValue.planCode, [mappedShippingValue]);
  }
  return shippingHashMap;
};

exports.shippingListMapper = (shippingList, planCode = null) => {
  if (!shippingList.length) {
    return [];
  }
  const shippingHashMap = getShippingHashMap(shippingList);
  return (
    planCode
      ? shippingHashMap.get(planCode)
      : getFirstKeyValuesFromObject(convertArrayToObject(shippingHashMap))
  ).sort((shippingOptionA, shippingOptionB) => shippingOptionA.cost - shippingOptionB.cost);
};

exports.paymentDraftValidationRules = {
  contactId: `required|regex:${idValidationRegex}`,
  partnerId: `required|regex:${idValidationRegex}`,
  planId: `required_if:planId,|regex:${idValidationRegex}`,
  paymentReference: "required_if:paymentReference,",
  toCurrency: "required_if:toCurrency,",
  fromCurrency: "required_if:fromCurrency,",
  amount: "required_if:amount,",
  upgradePlanId: `required_if:upgradePlanId,|regex:${idValidationRegex}`,
  productRef: "required_if:productRef,",
  cardDesign: "required_if:cardDesign,",
  shipping: "required_if:shipping,",
  preferredCardCurrency: "required_if:preferredCardCurrency,",
  discountCode: "required_if:discountCode,|string"
};

exports.paymentValidationRules = {
  contactId: `required|regex:${idValidationRegex}`,
  partnerId: `required|regex:${idValidationRegex}`,
  planId: `required|regex:${idValidationRegex}`,
  upgradePlanId: `required_if:upgradePlanId,|regex:${idValidationRegex}`,
  paymentType: "required",
  debitAmount: "required_if:debitAmount,",
  accountNo: "required_if:accountNo,",
  accountCurrency: "required_if:accountCurrency,",
  productRef: "required_if:productRef,",
  cardDesign: "required_if:cardDesign,",
  shipping: "required_if:shipping,",
  discountCode: "required_if:discountCode,|string"
};

const getUserState = ({countryCode, state, province}) =>{
  if(String(countryCode).toUpperCase() === "CA"){
    return variables.defaultCanadianState;
  }
  return  state || province;
};

exports.getFormattedUserData = (userDetails) =>{
  const userData = {
    id: userDetails.contactId,
    firstName: userDetails.latinFirstName,
    lastName: userDetails.latinLastName,
    dob: userDetails.dateOfBirth,
    postCode: userDetails.postCode,
    email: userDetails.emailAddress,
    city: userDetails.city,
    country: String(userDetails.countryCode).toUpperCase(),
    address: `${userDetails.addressLine1}${
      userDetails.addressLine2 ? `, ${userDetails.addressLine2}` : ""
    }`
  };
  if(variables.stateRequiredCountries.indexOf(userData.country) > -1){
    userData.state = getUserState(userDetails);
  }
  return userData;
};
exports.successResponse = ctx => {
  ctx.status = 200;
  ctx.body = "";
};
exports.errorResponse = ctx => {
  ctx.status = 400;
  ctx.body = "";
};
const formattedYearLength = 2;
exports.formatYear = year =>
  `${String(new Date().getFullYear()).substring(0, formattedYearLength)}${year}`;

exports.getVirtualCardCreateReturnAndCallbackUrl = () => {
  return {
    returnUrl: `${variables.apexxUrls.virtualCardCreateReturn}`,
    callbackUrl: `${variables.apexxUrls.virtualCardCreateCallback}`
  };
};
exports.getTopupReturnAndCallbackUrl = virtualCardRoute => {
  return virtualCardRoute ? {
    returnUrl: `${variables.apexxUrls.virtualCardActivationReturn}`,
    callbackUrl: `${variables.apexxUrls.virtualCardActivationCallback}`
  } : {
    returnUrl: `${variables.apexxUrls.topupReturn}`,
    callbackUrl: `${variables.apexxUrls.topupCallback}`
  };
};
exports.getTotpConfirmTokenObject = (ctx, draftType, draftData) => {
  return {
    draftType,
    draftData,
    route: variables.tokenRoutes.SIGN,
    traceId: ctx.appCtx.getSpan().context().toString(),
    ip: ctx.appCtx.ip,
    type: variables.tokenTypes.confirm,
    contactId: ctx.req.headers.contactid,
    email: ctx.req.headers.emailaddress,
    partnerId: ctx.req.headers.partnerid,
    deviceId: ctx.req.headers.deviceid,
    accessPolicy: ctx.req.headers.accesspolicy,
    mfaType: ctx.req.headers.mfatype
  };
};

exports.getConfirmToken = async (ctx, draftType, draftData) =>
  TOTP.main(
    this.getTotpConfirmTokenObject(ctx, draftType, draftData),
    variables.drafterArn
  ).catch(error => {
    ctx.log.error(error);
    throw Object.assign(new Error(), {
      status: statusCodes.BAD_REQUEST,
      message: error
    });
  });

exports.isCardUpgradable = async (
  appCtx,
  { subscription, preferredCardCurrency, productRef, cardDesign }
) => {
  const { planId, preferredCardCardDesign, preferredCardProductRef } =
    subscription;
  const { currencies = {} } = await DDB.getPlanById(appCtx, planId);
  const availableCards = currencies.card.config[preferredCardCurrency].list;
  const currentCard = availableCards.filter(
    card =>
      card.productRef === preferredCardProductRef &&
      card.cardDesign === preferredCardCardDesign
  );
  const requestedCard = availableCards.filter(
    card => card.productRef === productRef && card.cardDesign === cardDesign
  );
  if (!requestedCard.length || !currentCard.length) {
    throw Object.assign(new Error(), {
      status: statusCodes.BAD_REQUEST,
      error: {
        code: 40098
      }
    });
  }
  const currentCardCost = currentCard[0].cost;
  const requestedCardCost = requestedCard[0].cost;
  if (currentCardCost >= requestedCardCost) {
    throw Object.assign(new Error(), {
      status: statusCodes.BAD_REQUEST,
      error: {
        code: 40098
      }
    });
  }
  return true;
};

exports.getAccountTypeName = accountType => {
  return accountType === variables.accountTypes.eWallet ? "wallet" : "card";
};
