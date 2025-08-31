const { removedFalsyAttribute } = require("au-helpers").objectHelpers;
const stringifySafe = require("au-helpers").stringifySafe;
const variables = require("../variables");
const DDB = require("../models/DDB");
const SQS = require("../models/SQS");
const userModel = require("../models/User");
const apexxModel = require("../models/Apexx");
const {
  reasonByCode,
  cvvResponse,
  avsResponse
} = require("../helpers/apexxErrorHandler");
const { formatYear, successResponse, errorResponse } = require("../helpers");
const cardPurchaseUtility = require("../utilities/cardPurchase");
const UserModel = require("../models/User");
const { getAvsAndCvcCheck } = require("../utilities/stripePaymentProcessors");
const { updatePaymentItemInDdbAndCrm } = require("../models/Common");
const { getApexxCardIssuerCountry } = require("../helpers/getApexxCardIssuer");

const getFormattedCardNumber = cardNumber => {
  return cardNumber
    .substr(cardNumber.length - variables.cardLastDigitsLength)
    .padStart(variables.cardNumberLength, "*");
};

exports.processReturn = async ctx => {
  const { id: paymentId } = ctx.query;
  let origin;
  try {
    const {
      _id: externalTransactionId,
      card_number: cardNumber,
      expiry_month: expiryMonth,
      expiry_year: expiryYear,
      status,
      token
    } = ctx.request.body;
    const paymentDetails = await DDB.getPaymentItemByPaymentId(
      ctx.appCtx,
      paymentId
    );
    if (!Object.keys(paymentDetails).length) {
      ctx.log.error("No Transaction found", paymentId);
      ctx.response.redirect(
        `${origin}/onboarding/membership/card-verified?status=failed&transactionId=${paymentId}`
      );
    }
    origin = paymentDetails.origin;
    let redirectionStatus = "success",
      tokenData = {
        token,
        cardNumber,
        expiryMonth: expiryMonth,
        expiryYear: formatYear(expiryYear)
      },
      txnInputs = {
        reference: externalTransactionId,
        externalTransactionId
      };
    if (variables.failedTransactionStatus.includes(status)) {
      redirectionStatus = "failed";
      txnInputs = {
        ...txnInputs,
        transactionStatus: variables.processorTransactionStatus.FAILED,
        isConfirmed: true
      };
      tokenData = {
        ...tokenData,
        cardSaved: false
      };
    } else if (
      status === variables.apexxStatus.CAPTURED &&
      !paymentDetails.isConfirmed &&
      !paymentDetails.locked
    ) {
      let paymentLockFailed = false;
      await DDB.updatePaymentItem(
        ctx.appCtx,
        {
          contactId: paymentDetails.contactId,
          paymentId: paymentId
        },
        {
          hasLockValue: { locked: true },
          transactionStatus: variables.processorTransactionStatus.CAPTURED
        }
      ).catch(error => {
        paymentLockFailed = true;
        ctx.log.error(stringifySafe(error, null, variables.stringifySpace));
      });
      if (!paymentLockFailed) {
        const { partnerId } = await userModel.getById(
          ctx.appCtx,
          paymentDetails.contactId
        );

        let purchaseStatus = "";
        const historyRequest = {
          paymentMethod: variables.paymentMethods.CREDITCARD.toLowerCase(),
          paymentAccount: getFormattedCardNumber(String(cardNumber)),
          transactionId: paymentId
        };
        await cardPurchaseUtility
          .handlePurchaseProcess(ctx.appCtx, {
            contactId: paymentDetails.contactId,
            partnerId,
            planId: paymentDetails.planId,
            discountCode: paymentDetails.discountCode,
            preferredCardCurrency: paymentDetails.preferredCardCurrency,
            productRef: paymentDetails.productRef,
            cardDesign: paymentDetails.cardDesign,
            shipping: paymentDetails.shipping,
            subscriptionId: paymentDetails.subscriptionId,
            historyRequest
          })
          .then(() => {
            purchaseStatus = variables.processorTransactionStatus.COMPLETE;
          })
          .catch(() => {
            redirectionStatus = "failed";
            purchaseStatus = variables.processorTransactionStatus.FAILED;
          });
        txnInputs = {
          ...txnInputs,
          transactionStatus: purchaseStatus,
          hasLockValue: { locked: false },
          isConfirmed: true
        };
        tokenData = {
          ...tokenData,
          cardSaved: true
        };
      }
    }
    if (cardNumber) {
      await DDB.updateCardToken(
        ctx.appCtx,
        {
          contactId: paymentDetails.contactId,
          tokenId: paymentDetails.tokenId
        },
        removedFalsyAttribute({
          ...tokenData,
          bin: cardNumber.substring(0, variables.binLength),
          cardLast4Digits: cardNumber.substr(
            cardNumber.length - variables.cardLastDigitsLength
          ),
          paymentService: variables.paymentProcessorTransactionTypes.CREATE_CARD
        })
      );
      await SQS.sendMessageCRMUpdatePaymentTokenRecord(ctx.appCtx, {
        ...tokenData,
        tokenId: paymentDetails.tokenId
      });
    }
    await DDB.updatePaymentItem(
      ctx.appCtx,
      {
        contactId: paymentDetails.contactId,
        paymentId: paymentId
      },
      txnInputs
    );
    await SQS.sendMessageCRMUpdateProcessorTransaction(ctx.appCtx, {
      ...txnInputs,
      transactionId: paymentId
    });

    ctx.response.redirect(
      `${origin}/onboarding/membership/card-verified?status=${redirectionStatus}&transactionId=${paymentId}`
    );
  } catch (error) {
    ctx.response.redirect(
      `${origin}/onboarding/membership/card-verified?status=failed&transactionId=${paymentId}`
    );
  }
};

exports.processCallback = async ctx => {
  try {
    const {
      status,
      card_brand,
      card_type,
      card,
      _id: externalTransactionId,
      reason_code: reasonCode,
      avs_result: avsResult,
      cvv_result: cvvResult,
      merchant_reference: paymentId,
      issuer_name,
      issuer_country
    } = ctx.request.body;
    const issuerCountry = getApexxCardIssuerCountry(card, issuer_country);

    const txnDetails = await DDB.getPaymentItemByPaymentId(
      ctx.appCtx,
      paymentId
    );

    if (!Object.keys(txnDetails).length) {
      ctx.log.error("No Transaction found", paymentId);
      return successResponse(ctx);
    }

    const cardNumber = card.card_number;
    let txnInputs = {
        avsCheck: avsResponse[avsResult],
        cvvCheck: cvvResponse[cvvResult]
      },
      tokenData = {
        issuingCountry: issuerCountry,
        expiryMonth: card.expiry_month,
        expiryYear: formatYear(card.expiry_year)
      },
      cardSaved;
    if (variables.failedTransactionStatus.includes(status)) {
      txnInputs = {
        ...txnInputs,
        transactionStatus: variables.processorTransactionStatus.FAILED,
        failureReason: reasonByCode(reasonCode),
        failureCode: reasonCode,
        isConfirmed: true
      };
      tokenData = {
        ...tokenData,
        cardSaved: false
      };
    } else if (
      status === variables.apexxStatus.CAPTURED &&
      !txnDetails.isConfirmed
    ) {
      if (!txnDetails.locked) {
        cardSaved = true;
        let paymentLockFailed = false;
        await DDB.updatePaymentItem(
          ctx.appCtx,
          {
            contactId: txnDetails.contactId,
            paymentId: paymentId
          },
          {
            hasLockValue: { locked: true },
            transactionStatus: variables.processorTransactionStatus.CAPTURED
          }
        ).catch(error => {
          paymentLockFailed = true;
          ctx.log.error(stringifySafe(error, null, variables.stringifySpace));
        });
        if (paymentLockFailed) {
          return errorResponse(ctx);
        }
        const { partnerId } = await userModel.getById(
          ctx.appCtx,
          txnDetails.contactId
        );

        let purchaseStatus = "";
        const historyRequest = {
          paymentMethod: variables.paymentMethods.CREDITCARD.toLowerCase(),
          paymentAccount: getFormattedCardNumber(String(cardNumber)),
          transactionId: paymentId
        };
        await cardPurchaseUtility
          .handlePurchaseProcess(ctx.appCtx, {
            contactId: txnDetails.contactId,
            partnerId,
            planId: txnDetails.planId,
            discountCode: txnDetails.discountCode,
            preferredCardCurrency: txnDetails.preferredCardCurrency,
            productRef: txnDetails.productRef,
            cardDesign: txnDetails.cardDesign,
            shipping: txnDetails.shipping,
            subscriptionId: txnDetails.subscriptionId,
            historyRequest
          })
          .then(() => {
            purchaseStatus = variables.processorTransactionStatus.COMPLETE;
          })
          .catch(() => {
            purchaseStatus = variables.processorTransactionStatus.FAILED;
          });
        txnInputs = {
          ...txnInputs,
          transactionStatus: purchaseStatus,
          hasLockValue: { locked: false },
          isConfirmed: true
        };
      }
      let cardToken;
      const tokenDetails = await DDB.getPaymentProcessorToken(ctx.appCtx, {
        contactId: txnDetails.contactId,
        tokenId: txnDetails.tokenId
      });
      cardToken = tokenDetails.token;
      if (!tokenDetails.token) {
        const { card: apexxCardData } = await apexxModel.getPayment(
          ctx.appCtx,
          externalTransactionId,
          variables.paymentProcessorTransactionTypes[txnDetails.transactionType]
        );
        cardToken = apexxCardData.token;
      }
      tokenData = {
        ...tokenData,
        token: cardToken,
        cardSaved
      };
    }
    if (cardNumber) {
      await DDB.updateCardToken(
        ctx.appCtx,
        {
          contactId: txnDetails.contactId,
          tokenId: txnDetails.tokenId
        },
        removedFalsyAttribute({
          ...tokenData,
          cardNumber,
          bin: cardNumber.substring(0, variables.binLength),
          cardLast4Digits: cardNumber.substr(
            cardNumber.length - variables.cardLastDigitsLength
          ),
          paymentService: variables.paymentProcessorTransactionTypes.CREATE_CARD,
          cardType: `${card_brand}_${card_type}`,
          cardIssuer: issuer_name,
          cardCvvCheck: cvvResponse[cvvResult],
          cardAvsCheck: avsResponse[avsResult],
        })
      );
      await SQS.sendMessageCRMUpdatePaymentTokenRecord(ctx.appCtx, {
        ...tokenData,
        cardNumber,
        cardType:
          String(card_brand).toUpperCase() === "VISA"
            ? `${card_brand}_${card_type}`
            : card_brand,
        tokenId: txnDetails.tokenId
      });
    }
    await DDB.updatePaymentItem(
      ctx.appCtx,
      {
        contactId: txnDetails.contactId,
        paymentId: paymentId
      },
      txnInputs
    );
    await SQS.sendMessageCRMUpdateProcessorTransaction(ctx.appCtx, {
      ...txnInputs,
      transactionId: paymentId
    });
    return successResponse(ctx);
  } catch (error) {
    ctx.log.error(stringifySafe(error, null, variables.stringifySpace));
    return successResponse(ctx);
  }
};

exports.processStripeCardPurchaseCallbacks = async ctx => {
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
    const { transactionId } = metadata;
    const { avsCheck, cvcCheck } = getAvsAndCvcCheck(paymentMethodDetails);

    if (!paymentDetails.isConfirmed) {
      switch (type) {
        case variables.stripeCallbackTypes.CHARGE_SUCCEEDED:
          if (captured) {
            await DDB.updatePaymentItem(
              ctx.appCtx,
              {
                contactId: paymentDetails.contactId,
                paymentId: transactionId
              },
              {
                transactionStatus: variables.processorTransactionStatus.CAPTURED
              }
            );

            const { partnerId } = await UserModel.getById(
              ctx.appCtx,
              paymentDetails.contactId
            );
            const paymentProcessorToken = await DDB.getPaymentProcessorToken(
              ctx.appCtx,
              {
                tokenId: paymentDetails.tokenId,
                contactId: paymentDetails.contactId
              }
            );
            let transactionStatus, cardSaved;
            const historyRequest = {
              paymentMethod: variables.paymentMethods.CREDITCARD.toLowerCase(),
              paymentAccount: paymentProcessorToken.cardNumber,
              transactionId
            };
            await cardPurchaseUtility
              .handlePurchaseProcess(ctx.appCtx, {
                contactId: paymentDetails.contactId,
                partnerId,
                planId: paymentDetails.planId,
                discountCode: paymentDetails.discountCode,
                preferredCardCurrency: paymentDetails.preferredCardCurrency,
                productRef: paymentDetails.productRef,
                cardDesign: paymentDetails.cardDesign,
                shipping: paymentDetails.shipping,
                subscriptionId: paymentDetails.subscriptionId,
                historyRequest
              })
              .then(async () => {
                transactionStatus = variables.processorTransactionStatus.COMPLETE;
                cardSaved = true;
              })
              .catch(() => {
                transactionStatus = variables.processorTransactionStatus.FAILED;
                cardSaved = false;
              });

            await updatePaymentItemInDdbAndCrm(
              ctx.appCtx,
              {
                contactId: paymentDetails.contactId,
                paymentId: transactionId
              },
              {
                transactionStatus,
                chargeId,
                avsCheck,
                cvcCheck,
                isConfirmed: true
              }
            );
            if (!paymentProcessorToken.cardSaved && cardSaved) {
              await DDB.updateCardToken(
                ctx.appCtx,
                {
                  contactId: paymentDetails.contactId,
                  tokenId: paymentDetails.tokenId
                },
                {
                  cardSaved
                }
              );
              await SQS.sendMessageCRMUpdatePaymentTokenRecord(ctx.appCtx, {
                cardSaved,
                tokenId: paymentDetails.tokenId
              });
            }
          } else {
            await updatePaymentItemInDdbAndCrm(
              ctx.appCtx,
              {
                contactId: paymentDetails.contactId,
                paymentId: transactionId
              },
              {
                transactionStatus: variables.processorTransactionStatus.FAILED,
                failureReason: "Incomplete capture",
                chargeId,
                avsCheck,
                cvcCheck,
                isConfirmed: true
              }
            );
          }
          break;

        case variables.stripeCallbackTypes.CHARGE_FAILED:
          const {
            type,
            reason,
            network_status: networkStatus,
            seller_message: sellerMessage
          } = outcome;
          await updatePaymentItemInDdbAndCrm(
            ctx.appCtx,
            {
              contactId: paymentDetails.contactId,
              paymentId: transactionId
            },
            {
              reference: paymentIntentId,
              transactionStatus: variables.processorTransactionStatus.FAILED,
              failureCode: [failureCode, reason].join(";"),
              failureReason: [
                failureMessage,
                networkStatus,
                type,
                sellerMessage
              ].join(";"),
              chargeId,
              avsCheck,
              cvcCheck,
              isConfirmed: true
            }
          );
          break;

        default:
          ctx.log.info(stringifySafe({ type, data }, null, variables.stringifySpace));
      }
    }
    ctx.response.ok({}, "Callback successfully processed");
  } catch (error) {
    ctx.log.info(stringifySafe(error, null, variables.stringifySpace));
    ctx.response.ok({}, "");
  }
};
