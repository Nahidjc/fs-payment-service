const variables = require("../variables");
const SubscriptionModel = require("../models/Subscription");
const DDB = require("../models/DDB");
const SQS = require("../models/SQS");
const errorHandler = require("au-helpers").errorResponseHandler;
const { removedFalsyAttribute } = require("au-helpers").objectHelpers;
const {
  reasonByCode,
  cvvResponse,
  avsResponse
} = require("../helpers/apexxErrorHandler");
const { formatYear } = require("../helpers");
const { binLength, cardLastDigitsLength } = require("../variables");
const { getApexxCardIssuerCountry } = require("../helpers/getApexxCardIssuer");
const { stringifySafe } = require("au-helpers");

const successResponse = ctx => {
  ctx.status = 200;
  ctx.body = "";
};

exports.processReturn = async ctx => {
  let origin;
  try {
    const {
      status,
      token,
      card_number: cardNumber,
      expiry_month: expiryMonth,
      expiry_year: expiryYear,
      _id: externalTransactionId
    } = ctx.request.body;
    const { id: paymentId } = ctx.query;

    const txnDetails = await DDB.getPaymentItemByPaymentId(
      ctx.appCtx,
      paymentId
    );

    if (!Object.keys(txnDetails).length) {
      ctx.log.error("No Transaction found", paymentId);
      ctx.response.redirect(
        `${origin}/payment/card-verified?status=failed&transactionId=${paymentId}`
      );
    }

    origin = txnDetails.origin;
    let redirectStatus = `success`;
    let transactionStatus;
    let cardSaved = false;

    if (variables.failedTransactionStatus.includes(status) || !cardNumber) {
      redirectStatus = `failed`;
      transactionStatus = variables.processorTransactionStatus.FAILED;
    } else if (status === variables.apexxStatus.CAPTURED) {
      transactionStatus = variables.processorTransactionStatus.COMPLETE;
      cardSaved = true;
    }

    if (cardNumber) {
      const bin = cardNumber.substring(0, binLength);
      const tokenRequestData = {
        token,
        cardNumber,
        expiryMonth: expiryMonth,
        expiryYear: formatYear(expiryYear),
        cardSaved
      };

      await DDB.updateCardToken(
        ctx.appCtx,
        {
          contactId: txnDetails.contactId,
          tokenId: txnDetails.tokenId
        },
        removedFalsyAttribute({
          ...tokenRequestData,
          bin,
          cardLast4Digits: cardNumber.substr(
            cardNumber.length - cardLastDigitsLength
          )
        })
      );

      await SQS.sendMessageCRMUpdatePaymentTokenRecord(ctx.appCtx, {
        ...tokenRequestData,
        tokenId: txnDetails.tokenId
      });
    }

    const txnUpdateInputs = {
      reference: externalTransactionId,
      externalTransactionId,
      transactionStatus,
      isConfirmed: true,
    };

    await DDB.updatePaymentItem(
      ctx.appCtx,
      {
        contactId: txnDetails.contactId,
        paymentId: paymentId
      },
      txnUpdateInputs
    );
    await SQS.sendMessageCRMUpdateProcessorTransaction(ctx.appCtx, {
      ...txnUpdateInputs,
      transactionId: paymentId
    });

    ctx.response.redirect(
      `${origin}/payment/card-verified?status=${redirectStatus}&transactionId=${paymentId}&planId=${txnDetails.planId}`
    );
  } catch (error) {
    ctx.response.redirect(
      `${origin}/payment/card-verified?status=failed&transactionId=${ctx.query.id}`
    );
  }
};

exports.processCallback = async ctx => {
  try {
    const {
      status,
      reason_code: reasonCode,
      avs_result: avsResult,
      cvv_result: cvvResult,
      merchant_reference: paymentId,
      card_brand,
      card_type,
      issuer_name,
      issuer_country,
      card
    } = ctx.request.body;

    const issuerCountry = getApexxCardIssuerCountry(card, issuer_country);

    const txnDetails = await DDB.getPaymentItemByPaymentId(
      ctx.appCtx,
      paymentId
    );

    if (!Object.keys(txnDetails).length) {
      return successResponse(ctx);
    }

    let txnInputs;
    if (variables.failedTransactionStatus.includes(status)) {
      await DDB.updateCardToken(
        ctx.appCtx,
        {
          tokenId: txnDetails.tokenId,
          contactId: txnDetails.contactId
        },
        removedFalsyAttribute({
          cardType: `${card_brand}_${card_type}`,
          paymentService: variables.paymentTypes.SUBSCRIPTION,
          cardIssuer: issuer_name,
          issuingCountry: issuerCountry,
          cardCvvCheck: cvvResponse[cvvResult],
          cardAvsCheck: avsResponse[avsResult],
        })
      );
      SQS.sendMessageCRMUpdatePaymentTokenRecord(ctx.appCtx, {
        tokenId: txnDetails.tokenId,
        cardType:
          String(card_brand).toUpperCase() === "VISA"
            ? `${card_brand}_${card_type}`
            : card_brand,
        issuingCountry: issuerCountry
      });
      txnInputs = {
        transactionStatus: variables.processorTransactionStatus.FAILED,
        failureReason: reasonByCode(reasonCode),
        failureCode: reasonCode,
        avsCheck: avsResponse[avsResult],
        cvvCheck: cvvResponse[cvvResult],
        isConfirmed: true
      };

      await DDB.updatePaymentItem(
        ctx.appCtx,
        {
          paymentId: paymentId,
          contactId: txnDetails.contactId
        },
        txnInputs
      );
      SQS.sendMessageCRMUpdateProcessorTransaction(ctx.appCtx, {
        ...txnInputs,
        transactionId: paymentId
      });
      return successResponse(ctx);
    } else if (status === variables.apexxStatus.CAPTURED) {
      txnInputs = {
        isConfirmed: true,
        transactionStatus: variables.processorTransactionStatus.COMPLETE,
        avsCheck: avsResponse[avsResult],
        cvvCheck: cvvResponse[cvvResult]
      };
      const maskedPanPadLength = 16;
      const cardNumber = card["card_number"];
      let paymentAccountMaskedPan;
      if (cardNumber) {
        const cardLast4Digits = cardNumber.substr(
          cardNumber.length - cardLastDigitsLength
        );
        paymentAccountMaskedPan = String(cardLast4Digits).padStart(
          maskedPanPadLength,
          "*"
        );
      } else {
        const paymentSource = await DDB.getPaymentProcessorToken(ctx.appCtx, {
          contactId: txnDetails.contactId,
          tokenId: txnDetails.tokenId
        });
        paymentAccountMaskedPan = String(
          paymentSource.cardLast4Digits
        ).padStart(maskedPanPadLength, "*");
      }

      const subscriptionInputs = {
        planId: txnDetails.planId,
        contactId: txnDetails.contactId,
        transactionId: txnDetails.transactionId,
        paymentMethod: "creditcard",
        paymentAccountId: txnDetails.tokenId,
        paymentAccountMaskedPan,
        productRef: txnDetails.productRef,
        cardDesign: txnDetails.cardDesign,
        shipping: txnDetails.shipping,
        discountCodeId: txnDetails.discountCodeId
      };

      await DDB.updateCardToken(
        ctx.appCtx,
        {
          tokenId: txnDetails.tokenId,
          contactId: txnDetails.contactId
        },
        removedFalsyAttribute({
          cardCvvCheck: cvvResponse[cvvResult],
          cardAvsCheck: avsResponse[avsResult],
          paymentService: variables.paymentTypes.SUBSCRIPTION,
          cardType: `${card_brand}_${card_type}`,
          cardIssuer: issuer_name,
          issuingCountry: issuerCountry
        })
      );
      SQS.sendMessageCRMUpdatePaymentTokenRecord(ctx.appCtx, {
        tokenId: txnDetails.tokenId,
        cardType:
          String(card_brand).toUpperCase() === "VISA"
            ? `${card_brand}_${card_type}`
            : card_brand,
        issuingCountry: issuerCountry
      });

      await DDB.updatePaymentItem(
        ctx.appCtx,
        {
          contactId: txnDetails.contactId,
          paymentId: paymentId
        },
        txnInputs
      );
      SQS.sendMessageCRMUpdateProcessorTransaction(ctx.appCtx, {
        ...txnInputs,
        transactionId: paymentId
      });
      await SubscriptionModel.update(ctx.appCtx, subscriptionInputs);
      return successResponse(ctx);
    }
  } catch (error) {
    errorHandler(ctx, error);
    successResponse(ctx);
  }
};

exports.processStripeMembershipUpgrade = async ctx => {
  try {
    const { type, data, paymentDetails } = ctx.request.body;
    const {
      id: chargeId,
      captured,
      payment_method_details: paymentMethodDetails = {},
      payment_intent: paymentIntentId,
      failure_message: failureMessage,
      failure_code: failureCode,
      outcome = {},
      metadata = {}
    } = data.object;
    const { transactionId } = metadata;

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
              contactId: paymentDetails.contactId,
              planId: paymentDetails.planId,
              paymentMethod: variables.paymentMethods.CREDITCARD.toLowerCase(),
              transactionId: paymentDetails.transactionId,
              paymentAccountId: paymentDetails.tokenId,
              paymentAccountMaskedPan: String(
                paymentSource.cardLast4Digits
              ).padStart(variables.cardNumberLength, "*"),
              cardDesign: paymentDetails.cardDesign,
              productRef: paymentDetails.productRef,
              discountCodeId: paymentDetails.discountCodeId,
              shipping: paymentDetails.shipping,
            };

            await SubscriptionModel.update(ctx.appCtx, subscriptionInputs)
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
              chargeId,
              transactionStatus,
              cvcCheck,
              avsCheck,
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

            if (!paymentSource.cardSaved && cardSaved) {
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
              cvcCheck,
              avsCheck,
              isConfirmed: true,
              failureReason: "Incomplete capture",
            };
            await DDB.updatePaymentItem(
              ctx.appCtx,
              {
                contactId: paymentDetails.contactId,
                paymentId: transactionId,
              },
              txnUpdateInputs
            );
            await SQS.sendMessageCRMUpdateProcessorTransaction(ctx.appCtx, {
              ...txnUpdateInputs,
              transactionId,
            });
          }
          break;
        case variables.stripeCallbackTypes.CHARGE_FAILED:
          const {
            reason,
            type,
            network_status: networkStatus,
            seller_message: sellerMessage,
          } = outcome;
          txnUpdateInputs = {
            reference: paymentIntentId,
            avsCheck,
            chargeId,
            cvcCheck,
            failureCode: [failureCode, reason].join(";"),
            transactionStatus: variables.processorTransactionStatus.FAILED,
            failureReason: [
              failureMessage,
              networkStatus,
              type,
              sellerMessage,
            ].join(";"),
            isConfirmed: true,
          };
          await DDB.updatePaymentItem(
            ctx.appCtx,
            {
              contactId: paymentDetails.contactId,
              paymentId: transactionId,
            },
            txnUpdateInputs
          );
          await SQS.sendMessageCRMUpdateProcessorTransaction(ctx.appCtx, {
            ...txnUpdateInputs,
            transactionId,
          });
          break;
        default:
          ctx.log.info(
            stringifySafe({ type, data }, null, variables.stringifySpace)
          );
      }
    }

    ctx.response.ok({}, "Callback successfully processed");
  } catch (error) {
    ctx.log.info(stringifySafe(error, null, variables.stringifySpace));
    ctx.response.ok({}, "");
  }
};