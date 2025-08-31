const { stringifySafe } = require("au-helpers");
const DDB = require("../models/DDB");
const UserModel = require("../models/User");
const SQS = require("../models/SQS");
const variables = require("../variables/index");
const { amountMinusFee } = require("../helpers/getAmount");
const { topUpPayment } = require("../models/TopUp");
const virtualCardModel = require("../models/VirtualCard");

exports.processStripeTopup = async ctx => {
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
    const { transactionId, activateVirtualCard } = metadata;

    let avsCheck, cvcCheck;
    if (
      paymentMethodDetails.card &&
      Object.keys(paymentMethodDetails.card.checks).length
    ) {
      avsCheck = Object.keys(paymentMethodDetails.card.checks)
        .filter(key => String(key).toLowerCase() !== "cvc_check")
        .map(key => `${key}: ${paymentMethodDetails.card.checks[key]}`)
        .join(", ");
      cvcCheck = paymentMethodDetails.card.checks["cvc_check"];
    }

    if (!paymentDetails.isConfirmed) {
      let transactionUpdateInputs;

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
            const amount = amountMinusFee(
              paymentDetails.amount,
              paymentDetails.fee
            );
            let transactionStatus;
            let cardSaved;
            await topUpPayment(
              ctx.appCtx,
              {
                accountId: paymentDetails.accountId,
                amount,
                fee: paymentDetails.fee,
                feePercent: paymentDetails.feePercent,
                paymentProcessorTransactionId: transactionId
              },
              {
                contactId: paymentDetails.contactId,
                partnerId
              }
            )
              .then(async () => {
                transactionStatus =
                  variables.processorTransactionStatus.COMPLETE;
                cardSaved = true;
                if (activateVirtualCard) {
                  await virtualCardModel.activateVirtualCard(ctx.appCtx, {
                    contactId: paymentDetails.contactId,
                    partnerId,
                    accountId: paymentDetails.accountId
                  });
                }
              })
              .catch(() => {
                transactionStatus = variables.processorTransactionStatus.FAILED;
                cardSaved = false;
              });

            transactionUpdateInputs = {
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
              transactionUpdateInputs
            );

            SQS.sendMessageCRMUpdateProcessorTransaction(ctx.appCtx, {
              ...transactionUpdateInputs,
              transactionId
            });

            const paymentProcessorToken = await DDB.getPaymentProcessorToken(
              ctx.appCtx,
              {
                tokenId: paymentDetails.tokenId,
                contactId: paymentDetails.contactId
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

              SQS.sendMessageCRMUpdatePaymentTokenRecord(ctx.appCtx, {
                cardSaved,
                tokenId: paymentDetails.tokenId
              });
            }

          } else {
            transactionUpdateInputs = {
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
              transactionUpdateInputs
            );
            SQS.sendMessageCRMUpdateProcessorTransaction(ctx.appCtx, {
              ...transactionUpdateInputs,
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
          transactionUpdateInputs = {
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
            transactionUpdateInputs
          );
          SQS.sendMessageCRMUpdateProcessorTransaction(ctx.appCtx, {
            ...transactionUpdateInputs,
            transactionId
          });
          break;

        default:
          ctx.log.info(stringifySafe({ type, data }, null, 2));
      }
    }
    ctx.response.ok({}, "Callback successfully processed");
  } catch (error) {
    ctx.log.info(stringifySafe(error, null, 2));
    ctx.response.ok({}, "");
  }
};
