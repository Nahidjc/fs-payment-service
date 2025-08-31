const recurringModel = require("../models/Recurring");
const subscriptionModel = require("../models/Subscription");
const crmModel = require("../models/CRM");
const ApexxModel = require("../models/Apexx");
const SQS = require("../models/SQS");
const DDB = require("../models/DDB");
const {
  errorResponseHandler,
  statusCodes,
  stringifySafe
} = require("au-helpers");
const accountModel = require("../models/Account");
const { debitRecurring } = require("../models/Transaction");
const userModel = require("../models/User");
const variables = require("../variables");
const { getFormattedUserData } = require("../helpers");
const uuidV4 = require("uuid/v4");
const moment = require("moment");
const { recurringPayment: recurringPaymentByStripe } = require("../utilities/stripePaymentProcessors");
const { successResponse } = require("../helpers");
const {
  getCorporateDetails
} = require("../utilities/corprateWallet");

exports.createRecurring = async ctx => {
  try {
    const partnerId = ctx.req.headers.partnerid;
    const {
      contactId,
      amount,
      currency,
      recurringSequence,
      recurringPaymentAccount,
      recurringPaymentMethod,
      planId,
      planName,
      paymentProcessorTxnId,
      payThroughCorpWallet
    } = ctx.request.body;
    let recurringResponse = {};
    if (payThroughCorpWallet) {
      recurringResponse = await recurringByCorpWallet({
        appCtx: ctx.appCtx,
        contactId,
        partnerId,
        amount,
        currency,
        recurringSequence,
        planId,
        planName
      });
    } else {
      const processorToken = await DDB.getPaymentProcessorToken(ctx.appCtx, {
        contactId: contactId,
        tokenId: recurringPaymentAccount
      });
      if (
        processorToken &&
        (processorToken.paymentProcessor.toUpperCase() ===
          variables.paymentProcessor.CHECKOUT ||
          processorToken.paymentProcessor.toUpperCase() ===
            variables.paymentProcessor.APEXX)
      ) {
        recurringResponse = await recurringByApexx({
          appCtx: ctx.appCtx,
          contactId,
          partnerId,
          amount,
          currency,
          recurringSequence,
          recurringPaymentMethod,
          planId,
          planName,
          paymentProcessorTxnId,
          processorToken
        });
      }
      if (
        processorToken &&
        processorToken.paymentProcessor.toUpperCase() ===
          variables.paymentProcessor.STRIPE
      ) {
        recurringResponse = await recurringPaymentByStripe(ctx.appCtx, {
          contactId,
          partnerId,
          amount,
          currency,
          recurringSequence,
          recurringPaymentMethod,
          planId,
          planName,
          paymentProcessorTxnId,
          processorToken
        });
      }
    }

    ctx.response.ok(recurringResponse, "Recurring payment created");
  } catch (error) {
    errorResponseHandler(ctx, error);
  }
};

const storeHistory = (
  appCtx,
  { recurringResponse, subscriptionDetails, wirecardTxId, contactId }
) => {
  const sequenceType = recurringResponse.payment.periodic
    ? recurringResponse.payment.periodic["sequence-type"]
    : variables.recurringSequence.RECURRING;

  const period = recurringModel.getPeriod(sequenceType, subscriptionDetails);

  const historyRequest = {
    subscriptionId: subscriptionDetails.id,
    paymentDate: recurringModel.nowInUtc(),
    period,
    planName: subscriptionDetails.planName,
    paymentMethod:
      recurringResponse.payment["payment-methods"]["payment-method"][0].name,
    paymentAccount: recurringResponse.payment["card-token"]
      ? recurringResponse.payment["card-token"]["masked-account-number"]
      : "",
    total: recurringResponse.payment["requested-amount"].value,
    transactionId: recurringResponse.payment["transaction-id"],
    wirecardTxId,
    contactId
  };

  subscriptionModel.storeSubscriptionHistory(appCtx, historyRequest);
};

exports.manualRecurringCallback = async data => {
  const { appCtx, contactId, paymentObject, savedCardId } = data;

  const subscriptionDetails = await subscriptionModel.getContactSubscription(
    appCtx,
    contactId
  );

  const wirecardTxId = paymentObject.payment["request-id"];
  const sequenceType = paymentObject.payment.periodic
    ? paymentObject.payment.periodic["sequence-type"]
    : "";
  const paymentMethod =
    paymentObject.payment["payment-methods"]["payment-method"][0].name;

  const updateRequest = {
    contactId: contactId,
    transactionId: paymentObject.payment["transaction-id"],
    wirecardTxId
  };
  if (sequenceType === variables.recurringSequence.FIRST) {
    updateRequest.paymentMethod = paymentMethod;
    updateRequest.paymentAccount =
      paymentMethod.toUpperCase() === variables.paymentMethods.CREDITCARD
        ? savedCardId
        : "";
  } else {
    updateRequest.status = "ACTIVE";
    updateRequest.lastBillingDate = moment().format("YYYY-MM-DD");
  }
  subscriptionModel.updateMembershipSubscription(appCtx, updateRequest);

  storeHistory(appCtx, {
    recurringResponse: paymentObject,
    subscriptionDetails,
    wirecardTxId,
    contactId
  });
};

const recurringByApexx = async request => {
  const {
    appCtx,
    contactId,
    amount,
    currency,
    planId,
    planName,
    paymentProcessorTxnId,
    processorToken
  } = request;
  const userDetails = await userModel.getById(appCtx, contactId);
  await DDB.checkCountryApexxPaymentEnabled(appCtx, userDetails.countryCode);
  const transactionId = uuidV4();
  const reference = transactionId;

  // create payment item in ddb
  const createTransactionInputs = {
    amount,
    currencyCode: currency,
    transactionType: variables.paymentProcessorTransactionTypes.RE_SUBSCRIPTION,
    transactionStatus: variables.processorTransactionStatus.PENDING,
    reference,
    transactionId,
    contactId,
    paymentProcessorId: processorToken.paymentProcessorId,
    paymentProcessor: processorToken.paymentProcessor,
    tokenId: processorToken.tokenId,
    planId
  };

  await DDB.createPaymentItem(appCtx, createTransactionInputs);
  const paymentRequet = {
    sourceId: processorToken.token,
    paymentType: variables.paymentProcessorTransactionTypes.RE_SUBSCRIPTION,
    amount,
    currency,
    reference,
    transactionId,
    callbackUrl: `${variables.apexxUrls.membershipRecurring}?id=${transactionId}`,
    recurring: variables.apexxRecurringTypes.RECURRING,
    recipientDetails: getFormattedUserData(userDetails)
  };

  const paymentResponse = await ApexxModel.directPayment(
    appCtx,
    paymentRequet
  ).catch(async () => {
    await DDB.updatePaymentItem(
      appCtx,
      { contactId, paymentId: transactionId },
      {
        transactionStatus: variables.processorTransactionStatus.EXCEPTION
      }
    );
    createTransactionInputs.transactionStatus = variables.processorTransactionStatus.EXCEPTION;
  });

  // send message to create record in crm
  SQS.sendMessageCRMCreateProcessorTransaction(appCtx, createTransactionInputs);

  return {
    transactionId,
    recurringStatus:
      paymentResponse.status === variables.apexxStatus.CAPTURED
        ? "success"
        : "failed"
  };
};
const recurringByCorpWallet = async request => {
  const { appCtx, contactId, amount, partnerId } = request;
  
  const { corporateAccountId, corporateContactId, configuration } =
    await getCorporateDetails(appCtx, partnerId);
  if (configuration.services && !configuration.services.subsRecurringPaymentCorpWallet) {
    throw Object.assign(new Error(), {
      status: statusCodes.BAD_REQUEST,
      error: {
        code: 40015
      }
    });
  }
  const corporateWallet = await accountModel.getCorpWalletDetails(
    appCtx,
    corporateAccountId,
    partnerId,
    corporateContactId
  );

  if (corporateWallet.currentBalance < amount) {
    throw Object.assign(new Error(), {
      status: statusCodes.BAD_REQUEST,
      error: {
        code: 40049
      }
    });
  }
  const debitRequest = {
    accountNo: corporateWallet.accountNo,
    currencyCode: corporateWallet.currencyCode,
    amount: amount,
    contactId: corporateContactId,
    reference: `resub-by-CorpWallet-${contactId}`
  };

  await debitRecurring(appCtx, debitRequest);

  return {
    recurringStatus: "success"
  };
};

exports.processStripeRecurringSubsCallback = async (ctx) => {
  try {
    const { type, data, paymentDetails } = ctx.request.body;
    const {
      id: chargeId,
      captured,
      payment_method_details: paymentMethodDetails = {},
      payment_intent: paymentIntentId,
      failure_code: failureCode,
      failure_message: failureMessage,
      outcome = {},
      metadata = {}
    } = data.object;
    const { transactionId, manualResub } = metadata;
    let avsCheck, cvcCheck;
    if (
      paymentMethodDetails.card &&
      Object.keys(paymentMethodDetails.card.checks).length
    ) {
      avsCheck = Object.keys(paymentMethodDetails.card.checks)
        .filter((key) => String(key).toLowerCase() !== "cvc_check")
        .map((key) => `${key}: ${paymentMethodDetails.card.checks[key]}`)
        .join(", ");
      cvcCheck = paymentMethodDetails.card.checks["cvc_check"];
    }
    if (!paymentDetails.isConfirmed) {
      const paymentSource = await DDB.getPaymentProcessorToken(ctx.appCtx, {
        contactId: paymentDetails.contactId,
        tokenId: paymentDetails.tokenId
      });
      let transactionInputs;
      switch (type) {
        case variables.stripeCallbackTypes.CHARGE_SUCCEEDED:
          if (captured) {
            transactionInputs = {
              transactionStatus: variables.processorTransactionStatus.COMPLETE,
              reference: transactionId,
              chargeId,
              avsCheck,
              cvcCheck,
              paymentIntentId,
              isConfirmed: true
            };
            await DDB.updatePaymentItem(
              ctx.appCtx,
              {
                contactId: paymentDetails.contactId,
                paymentId: transactionId
              },
              transactionInputs
            );
            await SQS.sendMessageCRMUpdateProcessorTransaction(ctx.appCtx, {
              ...transactionInputs,
              transactionId: paymentDetails.transactionId
            });
            if (manualResub) {
              if (!paymentSource.cardSaved) {
                await DDB.updateCardToken(
                  ctx.appCtx,
                  {
                    contactId: paymentDetails.contactId,
                    tokenId: paymentDetails.tokenId
                  },
                  {
                    cardSaved: true
                  }
                );
                await SQS.sendMessageCRMUpdatePaymentTokenRecord(ctx.appCtx, {
                  cardSaved: true,
                  tokenId: paymentDetails.tokenId
                });
              }
              const dateLength = 10;
              const updateRequest = {
                contactId: paymentDetails.contactId,
                transactionId,
                status: "ACTIVE",
                lastBillingDate: new Date().toISOString().slice(0, dateLength)
              };
              await subscriptionModel.updateMembershipSubscription(
                ctx.appCtx,
                updateRequest
              );
            }
            const subscriptionDetails =
              await subscriptionModel.getContactSubscription(
                ctx.appCtx,
                paymentDetails.contactId
              );
            const period = recurringModel.getPeriod(
              variables.recurringSequence.RECURRING,
              subscriptionDetails
            );
            const historyRequest = {
              subscriptionId: subscriptionDetails.id,
              paymentDate: recurringModel.nowInUtc(),
              period,
              planName: subscriptionDetails.planName,
              paymentMethod: "creditcard",
              paymentAccount: paymentSource.cardNumber,
              total: subscriptionDetails.nextBillingAmount,
              transactionId: transactionId,
              contactId: paymentDetails.contactId,
              event: variables.subscriptionEvents.SUBSCRIPTION_RECURRING
            };
            await subscriptionModel.storeSubscriptionHistory(
              ctx.appCtx,
              historyRequest
            );
          } else {
            transactionInputs = {
              transactionStatus: variables.processorTransactionStatus.FAILED,
              chargeId,
              avsCheck,
              cvcCheck,
              failureReason: "Incomplete capture",
              isConfirmed: true
            };
            await DDB.updatePaymentItem(
              ctx.appCtx,
              {
                contactId: paymentDetails.contactId,
                paymentId: transactionId
              },
              transactionInputs
            );
            await SQS.sendMessageCRMUpdateProcessorTransaction(ctx.appCtx, {
              ...transactionInputs,
              transactionId
            });
          }
          break;
        case variables.stripeCallbackTypes.CHARGE_FAILED:
          const {
            reason,
            network_status: networkStatus,
            type,
            seller_message: sellerMessage
          } = outcome;
          transactionInputs = {
            reference: paymentIntentId,
            transactionStatus: variables.processorTransactionStatus.FAILED,
            chargeId,
            avsCheck,
            cvcCheck,
            failureCode: [failureCode, reason].join(";"),
            failureReason: [
              failureMessage,
              networkStatus,
              type,
              sellerMessage
            ].join(";"),
            isConfirmed: true
          };
          await DDB.updatePaymentItem(
            ctx.appCtx,
            {
              contactId: paymentDetails.contactId,
              paymentId: transactionId
            },
            transactionInputs
          );
          await SQS.sendMessageCRMUpdateProcessorTransaction(ctx.appCtx, {
            ...transactionInputs,
            transactionId: transactionId
          });
          break;
        default:
          ctx.log.info(
            stringifySafe({ type, data }, null, variables.stringifySpace)
          );
      }
    }
    return successResponse(ctx);
  } catch (error) {
    errorResponseHandler(ctx, error);
    successResponse(ctx);
  }
};
