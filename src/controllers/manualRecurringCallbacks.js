const { errorResponseHandler, stringifySafe } = require("au-helpers");
const { removedFalsyAttribute } = require("au-helpers").objectHelpers;

const variables = require("../variables");
const DDB = require("../models/DDB");
const SQS = require("../models/SQS");
const SubscriptionModel = require("../models/Subscription");
const RecurringModel = require("../models/Recurring");
const {
  reasonByCode,
  cvvResponse,
  avsResponse
} = require("../helpers/apexxErrorHandler");
const { getApexxCardIssuerCountry } = require("../helpers/getApexxCardIssuer");

const yearStringLength = 2;
const cardLastDigits = 4;
const formatYear = year =>
  `${String(new Date().getFullYear()).substring(0, yearStringLength)}${year}`;

const errorResponse = ctx => {
  ctx.status = 400;
  ctx.body = "";
};

exports.processPaymentReturn = async ctx => {
  const { id: paymentId } = ctx.query;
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
    const paymentDetails = await DDB.getPaymentItemByPaymentId(
      ctx.appCtx,
      paymentId
    );

    if (!Object.keys(paymentDetails).length) {
      ctx.log.error("No Transaction found", paymentId);
      ctx.response.redirect(
        `${origin}/onboarding/lock-account/card-verified?status=failed&transactionId=${paymentId}`
      );
    }
    origin = paymentDetails.origin;
    let redirectStatus = `success`;
    let cardSaved = false;
    let transactionUpdateInputs = {};
    if (
      !Object.keys(paymentDetails).length ||
      status === variables.apexxStatus.FAILED ||
      status === variables.apexxStatus.DECLINED ||
      status === variables.apexxStatus.CANCELLED ||
      !cardNumber
    ) {
      redirectStatus = `failed`;

      transactionUpdateInputs = {
        reference: externalTransactionId,
        externalTransactionId,
        transactionStatus: variables.processorTransactionStatus.FAILED,
        isConfirmed: true,
      };
    } else if (status === variables.apexxStatus.CAPTURED) {
      cardSaved = true;
      if (!paymentDetails.isConfirmed) {
        if (!paymentDetails.locked) {
          transactionUpdateInputs = {
            reference: externalTransactionId,
            externalTransactionId,
          };

          let paymentLockFailed = false;
          await DDB.updatePaymentItem(
            ctx.appCtx,
            {
              contactId: paymentDetails.contactId,
              paymentId: paymentId,
            },
            {
              hasLockValue: { locked: true },
              transactionStatus: variables.processorTransactionStatus.CAPTURED,
            }
          ).catch((error) => {
            paymentLockFailed = true;
            ctx.log.error(stringifySafe(error, null, variables.stringifySpace));
          });

          if (!paymentLockFailed) {
            transactionUpdateInputs = {
              externalTransactionId,
              transactionStatus: variables.processorTransactionStatus.COMPLETE,
              paymentService:
                variables.paymentProcessorTransactionTypes.RE_SUBSCRIPTION,
              reference: externalTransactionId,
              isConfirmed: true,
            };

            await DDB.updatePaymentItem(
              ctx.appCtx,
              {
                contactId: paymentDetails.contactId,
                paymentId,
              },
              transactionUpdateInputs
            );

            await SQS.sendMessageCRMUpdateProcessorTransaction(ctx.appCtx, {
              ...transactionUpdateInputs,
              transactionId: paymentId,
            });

            const dateLength = 10;
            const updateRequest = {
              contactId: paymentDetails.contactId,
              transactionId: paymentId,
              status: "ACTIVE",
              lastBillingDate: new Date().toISOString().slice(0, dateLength),
            };
            await SubscriptionModel.updateMembershipSubscription(
              ctx.appCtx,
              updateRequest
            );

            const subscriptionDetails =
              await SubscriptionModel.getContactSubscription(
                ctx.appCtx,
                paymentDetails.contactId
              );

            const period = RecurringModel.getPeriod(
              variables.recurringSequence.RECURRING,
              subscriptionDetails
            );

            let formattedCardNumber;
            const formattedCardNumberDigits = 16;

            const cardLast4Digits = cardNumber.substr(cardNumber.length - cardLastDigits);

            formattedCardNumber = String(cardLast4Digits).padStart(
              formattedCardNumberDigits,
              "*"
            );

            const historyRequest = {
              contactId: paymentDetails.contactId,
              subscriptionId: subscriptionDetails.id,
              paymentDate: RecurringModel.nowInUtc(),
              period,
              transactionId: paymentId,
              planName: subscriptionDetails.planName,
              total: subscriptionDetails.nextBillingAmount,
              paymentMethod: "creditcard",
              paymentAccount: formattedCardNumber,
              event: variables.subscriptionEvents.SUBSCRIPTION_RECURRING,
            };
            await SubscriptionModel.storeSubscriptionHistory(
              ctx.appCtx,
              historyRequest
            );

            transactionUpdateInputs = {
              hasLockValue: { locked: false },
            };
          }
        } else {
          transactionUpdateInputs = {
            reference: externalTransactionId,
            externalTransactionId,
          };
        }
      } else {
        transactionUpdateInputs = {
          reference: externalTransactionId,
          externalTransactionId,
        };
      }
    }
    if (cardNumber) {
      const cardNumberLength = 6;
      const bin = cardNumber.substring(0, cardNumberLength);
      const tokenData = {
        token,
        cardNumber,
        expiryMonth: expiryMonth,
        expiryYear: formatYear(expiryYear),
        cardSaved
      };

      await DDB.updateCardToken(
        ctx.appCtx,
        {
          contactId: paymentDetails.contactId,
          tokenId: paymentDetails.tokenId,
        },
        removedFalsyAttribute({
          ...tokenData,
          bin,
          cardLast4Digits: cardNumber.substr(
            cardNumber.length - cardLastDigits
          ),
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
        paymentId: paymentId,
      },
      transactionUpdateInputs
    );

    SQS.sendMessageCRMUpdateProcessorTransaction(ctx.appCtx, {
      ...transactionUpdateInputs,
      transactionId: paymentId,
    });

    ctx.response.redirect(
      `${origin}/onboarding/lock-account/card-verified?status=${redirectStatus}&transactionId=${paymentId}&planId=${paymentDetails.planId}`
    );
  } catch (error) {
    ctx.response.redirect(
      `${origin}/onboarding/lock-account/card-verified?status=failed&transactionId=${paymentId}`
    );
  }
};

exports.processRecurringCallback = async ctx => {
  const {
    status,
    reason_code: reasonCode,
    avs_result: avsResult,
    cvv_result: cvvResult,
    card_brand,
    card_type,
    _id: externalTransactionId,
    merchant_reference: paymentId,
    issuer_name,
    issuer_country,
    card
  } = ctx.request.body;
  try {
    const issuerCountry = getApexxCardIssuerCountry(card, issuer_country);

    const txnDetails = await DDB.getPaymentItemByPaymentId(
      ctx.appCtx,
      paymentId
    );

    if (!Object.keys(txnDetails).length) {
      ctx.log.error("No Transaction found", paymentId);
      return successResponse(ctx);
    }

    let transactionInputs = {};
    const failedStatus = [
      variables.apexxStatus.CANCELLED,
      variables.apexxStatus.DECLINED,
      variables.apexxStatus.FAILED
    ];

    if (failedStatus.includes(status)) {
      await DDB.updateCardToken(
        ctx.appCtx,
        {
          contactId: txnDetails.contactId,
          tokenId: txnDetails.tokenId
        },
        removedFalsyAttribute({
          cardAvsCheck: avsResponse[avsResult],
          cardType: `${card_brand}_${card_type}`,
          cardIssuer: issuer_name,
          paymentService: variables.paymentProcessorTransactionTypes.RE_SUBSCRIPTION,
          cardCvvCheck: cvvResponse[cvvResult],
          issuingCountry: issuerCountry
        })
      );
      await SQS.sendMessageCRMUpdatePaymentTokenRecord(ctx.appCtx, {
        cardType:
          String(card_brand).toUpperCase() === "VISA"
            ? `${card_brand}_${card_type}`
            : card_brand,
        tokenId: txnDetails.tokenId,
        issuingCountry: issuerCountry
      });
      transactionInputs = {
        failureCode: reasonCode,
        reference: externalTransactionId,
        transactionStatus: "Failed",
        failureReason: reasonByCode(reasonCode),
        externalTransactionId,
        avsCheck: avsResponse[avsResult] || null,
        isConfirmed: true
      };

      await DDB.updatePaymentItem(
        ctx.appCtx,
        {
          contactId: txnDetails.contactId,
          paymentId
        },
        transactionInputs
      );
      await SQS.sendMessageCRMUpdateProcessorTransaction(ctx.appCtx, {
        ...transactionInputs,
        transactionId: paymentId
      });
      return successResponse(ctx);
    }

    if (status === variables.apexxStatus.CAPTURED) {
      if (!txnDetails.isConfirmed && !txnDetails.locked) {
        let paymentLockFailed = false;
        await DDB.updatePaymentItem(
          ctx.appCtx,
          {
            contactId: txnDetails.contactId,
            paymentId: paymentId,
          },
          {
            hasLockValue: { locked: true },
            transactionStatus: variables.processorTransactionStatus.CAPTURED,
          }
        ).catch((error) => {
          paymentLockFailed = true;
          ctx.log.error(stringifySafe(error, null, variables.stringifySpace));
        });

        if (paymentLockFailed) {
          return errorResponse(ctx);
        }

        const dateLength = 10;
        const updateRequest = {
          contactId: txnDetails.contactId,
          transactionId: paymentId,
          status: "ACTIVE",
          lastBillingDate: new Date().toISOString().slice(0, dateLength),
        };

        await SubscriptionModel.updateMembershipSubscription(
          ctx.appCtx,
          updateRequest
        );

        const subscriptionDetails =
          await SubscriptionModel.getContactSubscription(
            ctx.appCtx,
            txnDetails.contactId
          );

        const period = RecurringModel.getPeriod(
          variables.recurringSequence.RECURRING,
          subscriptionDetails
        );

        let formattedCardNumber;
        const cardMaxLastDigits = 12;
        const formattedCardNumberDigits = 16;

        const cardNumber = card["card_number"];

        if(cardNumber) {
          const cardLast4Digits = cardNumber.substr(cardNumber.length - cardLastDigits);
          formattedCardNumber = String(cardLast4Digits).padStart(
            formattedCardNumberDigits,
            "*"
          );
        }else {
          const paymentSource = await DDB.getPaymentProcessorToken(ctx.appCtx, {
            contactId: txnDetails.contactId,
            tokenId: txnDetails.tokenId,
          });

          if (String(paymentSource.cardLast4Digits).length < cardMaxLastDigits) {
            formattedCardNumber = String(paymentSource.cardLast4Digits).padStart(
              formattedCardNumberDigits,
              "*"
            );
          }
        }

        const historyRequest = {
          contactId: txnDetails.contactId,
          subscriptionId: subscriptionDetails.id,
          paymentDate: RecurringModel.nowInUtc(),
          period,
          transactionId: paymentId,
          planName: subscriptionDetails.planName,
          total: subscriptionDetails.nextBillingAmount,
          paymentMethod: "creditcard",
          paymentAccount: formattedCardNumber,
          event: variables.subscriptionEvents.SUBSCRIPTION_RECURRING,
        };

        await SubscriptionModel.storeSubscriptionHistory(
          ctx.appCtx,
          historyRequest
        );

        transactionInputs = {
          hasLockValue: { locked: false },
        };
      }
    }

    transactionInputs = {
      ...transactionInputs,
      externalTransactionId,
      transactionStatus: variables.processorTransactionStatus.COMPLETE,
      paymentService:
        variables.paymentProcessorTransactionTypes.RE_SUBSCRIPTION,
      reference: externalTransactionId,
      avsCheck: avsResponse[avsResult],
      cvvCheck: cvvResponse[cvvResult],
      isConfirmed: true,
    };

    await DDB.updateCardToken(
      ctx.appCtx,
      {
        contactId: txnDetails.contactId,
        tokenId: txnDetails.tokenId,
      },
      removedFalsyAttribute({
        paymentService:
          variables.paymentProcessorTransactionTypes.RE_SUBSCRIPTION,
        cardCvvCheck: cvvResponse[cvvResult],
        cardAvsCheck: avsResponse[avsResult],
        cardType: `${card_brand}_${card_type}`,
        cardIssuer: issuer_name,
        issuingCountry: issuerCountry,
      })
    );

    await SQS.sendMessageCRMUpdatePaymentTokenRecord(ctx.appCtx, {
      cardType:
        String(card_brand).toUpperCase() === "VISA"
          ? `${card_brand}_${card_type}`
          : card_brand,
      issuingCountry: issuerCountry,
      tokenId: txnDetails.tokenId,
    });

    await DDB.updatePaymentItem(
      ctx.appCtx,
      {
        contactId: txnDetails.contactId,
        paymentId: paymentId,
      },
      transactionInputs
    );

    SQS.sendMessageCRMUpdateProcessorTransaction(ctx.appCtx, {
      ...transactionInputs,
      transactionId: paymentId,
    });

    return successResponse(ctx);
  } catch (error) {
    errorResponseHandler(ctx, error);
    successResponse(ctx);
  }
};

const successResponse = ctx => {
  ctx.status = 200;
  ctx.body = "";
};
