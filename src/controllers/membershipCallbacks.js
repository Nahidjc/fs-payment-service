const { stringifySafe } = require("au-helpers");
const DDB = require("../models/DDB");
const SQS = require("../models/SQS");
const variables = require("../variables/index");
const SubscriptionModel = require("../models/Subscription");

exports.processStripeSubscription = async ctx => {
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

    let avsCheck, cvcCheck;
    if (
      paymentMethodDetails.card &&
      Object.keys(paymentMethodDetails.card.checks).length
    ) {
      cvcCheck = paymentMethodDetails.card.checks["cvc_check"];
      avsCheck = Object.keys(paymentMethodDetails.card.checks)
        .filter(key => String(key).toLowerCase() !== "cvc_check")
        .map(key => `${key}: ${paymentMethodDetails.card.checks[key]}`)
        .join(", ");
    }

    if (!paymentDetails.isConfirmed) {
      let txnUpdateInputs;

      switch (type) {
        case variables.stripeCallbackTypes.CHARGE_SUCCEEDED:
          if (captured) {
            await DDB.updatePaymentItem(
              ctx.appCtx,
              {
                paymentId: transactionId,
                contactId: paymentDetails.contactId
              },
              {
                transactionStatus: variables.processorTransactionStatus.CAPTURED
              }
            );
            const paymentSource = await DDB.getPaymentProcessorToken(ctx.appCtx, {
              contactId: paymentDetails.contactId,
              tokenId: paymentDetails.tokenId
            });
            let transactionStatus, cardSaved;

            const subscriptionInputs = {
              planId: paymentDetails.planId,
              contactId: paymentDetails.contactId,
              transactionId: paymentDetails.transactionId,
              paymentMethod: variables.paymentMethods.CREDITCARD.toLowerCase(),
              paymentAccountMaskedPan: String(
                paymentSource.cardLast4Digits
              ).padStart(variables.cardNumberLength, "*"),
              productRef: paymentDetails.productRef,
              cardDesign: paymentDetails.cardDesign,
              shipping: paymentDetails.shipping,
              discountCodeId: paymentDetails.discountCodeId,
              paymentAccountId: paymentDetails.tokenId
            };

            await SubscriptionModel.create(ctx.appCtx, subscriptionInputs)
              .then(async () => {
                cardSaved = true;
                transactionStatus =
                  variables.processorTransactionStatus.COMPLETE;
              })
              .catch(() => {
                cardSaved = false;
                transactionStatus = variables.processorTransactionStatus.FAILED;
              });

            txnUpdateInputs = {
              transactionStatus,
              chargeId,
              avsCheck,
              cvcCheck,
              isConfirmed: true
            };

            await DDB.updatePaymentItem(
              ctx.appCtx,
              {
                contactId: paymentDetails.contactId,
                paymentId: transactionId
              },
              txnUpdateInputs
            );

            await SQS.sendMessageCRMUpdateProcessorTransaction(ctx.appCtx, {
              ...txnUpdateInputs,
              transactionId
            });

            const paymentProcessorToken = await DDB.getPaymentProcessorToken(
              ctx.appCtx,
              {
                contactId: paymentDetails.contactId,
                tokenId: paymentDetails.tokenId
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
                tokenId: paymentDetails.tokenId,
                cardSaved
              });
            }
          } else {
            txnUpdateInputs = {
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
              txnUpdateInputs
            );
            await SQS.sendMessageCRMUpdateProcessorTransaction(ctx.appCtx, {
              ...txnUpdateInputs,
              transactionId
            });
          }
          break;

        case variables.stripeCallbackTypes.CHARGE_FAILED:
          const {
            reason,
            type,
            network_status: networkStatus,
            seller_message: sellerMessage
          } = outcome;
          txnUpdateInputs = {
            reference: paymentIntentId,
            chargeId,
            avsCheck,
            cvcCheck,
            transactionStatus: variables.processorTransactionStatus.FAILED,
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
            txnUpdateInputs
          );
          await SQS.sendMessageCRMUpdateProcessorTransaction(ctx.appCtx, {
            ...txnUpdateInputs,
            transactionId
          });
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
