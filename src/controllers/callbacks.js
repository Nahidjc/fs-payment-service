const uuid = require("uuid");
const errorHandler = require("au-helpers").errorResponseHandler;
const { removedFalsyAttribute } = require("au-helpers").objectHelpers;
const { statusCodes, stringifySafe } = require("au-helpers");
const variables = require("../variables");
const CRMModel = require("../models/CRM");
const SubscriptionModel = require("../models/Subscription");
const DDB = require("../models/DDB");
const SQS = require("../models/SQS");
const RecurringModel = require("../models/Recurring");
const { topUpPayment } = require("../models/TopUp");
const userModel = require("../models/User");
const apexxModel = require("../models/Apexx");
const {
  reasonByCode,
  cvvResponse,
  avsResponse
} = require("../helpers/apexxErrorHandler");
const { getApexxCardIssuerCountry } = require("../helpers/getApexxCardIssuer");
const amountMinusFee = require("../helpers/getAmount").amountMinusFee;

const formatYear = year =>
  `${String(new Date().getFullYear()).substring(0, 2)}${year}`;

const binLength = 6;
const cardLastDigitsLength = 4;
const stringifySpace = 2;

exports.wirecardCallback = ctx => {
  ctx.response.ok({}, "");
};

exports.wirecardIPN = ctx => {
  ctx.response.ok({}, "");
};

exports.checkoutPayment = ctx => {
  ctx.response.ok({}, "");
};

const successResponse = ctx => {
  ctx.status = 200;
  ctx.body = "";
  return;
};

const errorResponse = ctx => {
  ctx.status = 400;
  ctx.body = "";
};

// apexx webhooks

exports.processPaymentReturn = async ctx => {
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
    let redirectStatus = `success`;
    let transactionStatus = variables.processorTransactionStatus.COMPLETE;
    let cardSaved = false;
    let transactionUpdateInputs = {};
    let isConfirmed;

    if (
      status === variables.apexxStatus.FAILED ||
      status === variables.apexxStatus.DECLINED ||
      status === variables.apexxStatus.CANCELLED ||
      !cardNumber
    ) {
      redirectStatus = `failed`;
      transactionStatus = variables.processorTransactionStatus.FAILED;
      isConfirmed = true;
    } else if (status === variables.apexxStatus.CAPTURED) {
      cardSaved = true;
      if (!paymentDetails.isConfirmed && !paymentDetails.locked) {
        let paymentLockFailed = false;
        await DDB.updatePaymentItem(
          ctx.appCtx,
          {
            contactId: paymentDetails.contactId,
            paymentId
          },
          {
            hasLockValue: { locked: true },
            transactionStatus: variables.processorTransactionStatus.CAPTURED
          }
        ).catch(error => {
          paymentLockFailed = true;
          ctx.log.error(stringifySafe(error, null, stringifySpace));
        });

        if (!paymentLockFailed) {
          const cardLast4Digits = cardNumber.substr(cardNumber.length - 4);
          const maskedPanPadLength = 16;
          isConfirmed = true;
          const subscriptionInputs = {
            planId: paymentDetails.planId,
            contactId: paymentDetails.contactId,
            transactionId: paymentDetails.transactionId,
            paymentMethod: "creditcard",
            paymentAccountMaskedPan: String(cardLast4Digits).padStart(
              maskedPanPadLength,
              "*"
            ),
            productRef: paymentDetails.productRef,
            cardDesign: paymentDetails.cardDesign,
            shipping: paymentDetails.shipping,
            discountCodeId: paymentDetails.discountCodeId,
            paymentAccountId: paymentDetails.tokenId
          };
          await SubscriptionModel.create(ctx.appCtx, subscriptionInputs).catch(
            error => {
              transactionStatus = variables.processorTransactionStatus.FAILED;
              ctx.log.error(stringifySafe(error, null, stringifySpace));
            }
          );
          transactionUpdateInputs = {
            hasLockValue: { locked: false }
          };
        }
      }
    }

    transactionUpdateInputs = {
      ...transactionUpdateInputs,
      reference: externalTransactionId,
      externalTransactionId,
      transactionStatus,
      isConfirmed
    };

    if (cardNumber) {
      const bin = cardNumber.substring(0, 6);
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
          tokenId: paymentDetails.tokenId
        },
        removedFalsyAttribute({
          ...tokenData,
          bin,
          cardLast4Digits: cardNumber.substr(cardNumber.length - 4)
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
      removedFalsyAttribute(transactionUpdateInputs)
    );
    await SQS.sendMessageCRMUpdateProcessorTransaction(ctx.appCtx, {
      ...transactionUpdateInputs,
      transactionId: paymentId
    });

    ctx.response.redirect(
      `${origin}/onboarding/membership/card-verified?status=${redirectStatus}&transactionId=${paymentId}&planId=${paymentDetails.planId}`
    );
  } catch (error) {
    ctx.response.redirect(
      `${origin}/onboarding/membership/card-verified?status=failed&transactionId=${ctx.query.id}`
    );
  }
};

exports.processPaymentCallback = async ctx => {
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

  try {
    const issuerCountry = getApexxCardIssuerCountry(card, issuer_country);

    const txnDetails = await DDB.getPaymentItemByPaymentId(
      ctx.appCtx,
      paymentId
    );

    if (!Object.keys(txnDetails).length) {
      return successResponse(ctx);
    }

    let transactionInputs;
    switch (status) {
      case variables.apexxStatus.CANCELLED:
      case variables.apexxStatus.DECLINED:
      case variables.apexxStatus.FAILED:
        await DDB.updateCardToken(
          ctx.appCtx,
          {
            contactId: txnDetails.contactId,
            tokenId: txnDetails.tokenId
          },
          removedFalsyAttribute({
            paymentService: variables.paymentTypes.SUBSCRIPTION,
            cardCvvCheck: cvvResponse[cvvResult],
            cardAvsCheck: avsResponse[avsResult],
            cardType: `${card_brand}_${card_type}`,
            cardIssuer: issuer_name,
            issuingCountry: issuerCountry
          })
        );
        await SQS.sendMessageCRMUpdatePaymentTokenRecord(ctx.appCtx, {
          cardType:
            String(card_brand).toUpperCase() === "VISA"
              ? `${card_brand}_${card_type}`
              : card_brand,
          issuingCountry: issuerCountry,
          tokenId: txnDetails.tokenId
        });
        transactionInputs = {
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
            contactId: txnDetails.contactId,
            paymentId: paymentId
          },
          transactionInputs
        );
        await SQS.sendMessageCRMUpdateProcessorTransaction(ctx.appCtx, {
          ...transactionInputs,
          transactionId: paymentId
        });

        return successResponse(ctx);

      case variables.apexxStatus.CAPTURED:
        if (!txnDetails.isConfirmed && !txnDetails.locked) {
          let paymentLockFailed = false;
          await DDB.updatePaymentItem(
            ctx.appCtx,
            {
              contactId: txnDetails.contactId,
              paymentId
            },
            {
              hasLockValue: { locked: true },
              transactionStatus: variables.processorTransactionStatus.CAPTURED
            }
          ).catch(error => {
            paymentLockFailed = true;
            ctx.log.error(stringifySafe(error, null, stringifySpace));
          });
          if (paymentLockFailed) {
            return errorResponse(ctx);
          }

          const maskedPanPadLength = 16;
          const cardNumber = card["card_number"];
          let paymentAccountMaskedPan;
          if (cardNumber) {
            const cardLast4Digits = cardNumber.substr(cardNumber.length - cardLastDigitsLength);
            paymentAccountMaskedPan = String(cardLast4Digits).padStart(
              maskedPanPadLength,
              "*"
            );
          } else {
            const paymentSource = await DDB.getPaymentProcessorToken(
              ctx.appCtx,
              {
                contactId: txnDetails.contactId,
                tokenId: txnDetails.tokenId
              }
            );
            paymentAccountMaskedPan = String(
              paymentSource.cardLast4Digits
            ).padStart(maskedPanPadLength, "*");
          }

          const subscriptionInputs = {
            planId: txnDetails.planId,
            contactId: txnDetails.contactId,
            transactionId: txnDetails.transactionId,
            paymentMethod: "creditcard",
            paymentAccountMaskedPan,
            productRef: txnDetails.productRef,
            cardDesign: txnDetails.cardDesign,
            shipping: txnDetails.shipping,
            discountCodeId: txnDetails.discountCodeId,
            paymentAccountId: txnDetails.tokenId
          };

          await SubscriptionModel.create(ctx.appCtx, subscriptionInputs);
        }

        transactionInputs = {
          transactionStatus: variables.processorTransactionStatus.COMPLETE,
          avsCheck: avsResponse[avsResult],
          cvvCheck: cvvResponse[cvvResult],
          isConfirmed: true,
          hasLockValue: { locked: false }
        };

        await DDB.updateCardToken(
          ctx.appCtx,
          {
            contactId: txnDetails.contactId,
            tokenId: txnDetails.tokenId
          },
          removedFalsyAttribute({
            paymentService: variables.paymentTypes.SUBSCRIPTION,
            cardCvvCheck: cvvResponse[cvvResult],
            cardAvsCheck: avsResponse[avsResult],
            cardType: `${card_brand}_${card_type}`,
            cardIssuer: issuer_name,
            issuingCountry: issuerCountry
          })
        );
        await SQS.sendMessageCRMUpdatePaymentTokenRecord(ctx.appCtx, {
          cardType:
            String(card_brand).toUpperCase() === "VISA"
              ? `${card_brand}_${card_type}`
              : card_brand,
          issuingCountry: issuerCountry,
          tokenId: txnDetails.tokenId
        });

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
  } catch (error) {
    errorHandler(ctx, error);
    successResponse(ctx);
  }
};

exports.processRecurringCallback = async ctx => {
  const {
    status,
    reason_code: reasonCode,
    avs_result: avsResult,
    cvv_result: cvvResult,
    _id: externalTransactionId,
    merchant_reference: paymentId
  } = ctx.request.body;

  try {
    const txnDetails = await DDB.getPaymentItemByPaymentId(
      ctx.appCtx,
      paymentId
    );

    if (!Object.keys(txnDetails).length) {
      return successResponse(ctx);
    }

    const paymentSource = await DDB.getPaymentProcessorToken(ctx.appCtx, {
      contactId: txnDetails.contactId,
      tokenId: txnDetails.tokenId
    });

    let transactionInputs;
    switch (status) {
      case variables.apexxStatus.CANCELLED:
      case variables.apexxStatus.DECLINED:
      case variables.apexxStatus.FAILED:
        transactionInputs = {
          transactionStatus: "Failed",
          failureReason: reasonByCode(reasonCode),
          failureCode: reasonCode,
          reference: externalTransactionId,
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
        SQS.sendMessageCRMUpdateProcessorTransaction(ctx.appCtx, {
          ...transactionInputs,
          transactionId: paymentId
        });

        isPaymentProcessed = true;
        break;

      case variables.apexxStatus.CAPTURED:
        transactionInputs = {
          transactionStatus: "Complete",
          reference: externalTransactionId,
          externalTransactionId,
          avsCheck: avsResponse[avsResult],
          cvvCheck: cvvResponse[cvvResult],
          isConfirmed: true
        };
        await DDB.updatePaymentItem(
          ctx.appCtx,
          {
            contactId: txnDetails.contactId,
            paymentId
          },
          { ...transactionInputs }
        );
        SQS.sendMessageCRMUpdateProcessorTransaction(ctx.appCtx, {
          ...transactionInputs,
          transactionId: paymentId
        });

        const subscriptionDetails = await SubscriptionModel.getContactSubscription(
          ctx.appCtx,
          txnDetails.contactId
        );
        const period = RecurringModel.getPeriod(
          variables.recurringSequence.RECURRING,
          subscriptionDetails
        );
        let formattedCardNumber;
        if (String(paymentSource.cardLast4Digits).length < 12) {
          formattedCardNumber = String(paymentSource.cardLast4Digits).padStart(
            16,
            "*"
          );
        }
        const historyRequest = {
          subscriptionId: subscriptionDetails.id,
          paymentDate: RecurringModel.nowInUtc(),
          period,
          planName: subscriptionDetails.planName,
          paymentMethod: "creditcard",
          paymentAccount: formattedCardNumber,
          total: subscriptionDetails.nextBillingAmount,
          transactionId: paymentId,
          contactId: txnDetails.contactId,
          event: variables.subscriptionEvents.SUBSCRIPTION_RECURRING
        };
        await SubscriptionModel.storeSubscriptionHistory(
          ctx.appCtx,
          historyRequest
        );
        isPaymentProcessed = true;
        break;
    }
    return successResponse(ctx);
  } catch (error) {
    errorHandler(ctx, error);
    successResponse(ctx);
  }
};

exports.processTopupCallback = async ctx => {
  const {
    status,
    merchant_reference: paymentId,
    reason_code: reasonCode,
    avs_result: avsResult,
    cvv_result: cvvResult,
    card_brand,
    card_type,
    issuer_name,
    issuer_country,
    card,
    _id: externalTransactionId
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
    const cardNumber = card.card_number;
    let transactionInputs = {};
    let tokenInfo = {};
    if (status === variables.apexxStatus.CAPTURED) {
      let cardData = {};
      let paymentLockFailed = false;
      let transactionStatus = variables.processorTransactionStatus.COMPLETE;
      await DDB.updatePaymentItem(
        ctx.appCtx,
        {
          contactId: txnDetails.contactId,
          paymentId
        },
        {
          hasLockValue: { locked: true },
          transactionStatus: variables.processorTransactionStatus.CAPTURED
        }
      ).catch(error => {
        paymentLockFailed = true;
        ctx.log.error(stringifySafe(error, null, stringifySpace));
      });

      if (paymentLockFailed) {
        return errorResponse(ctx);
      }

      const tokenDetails = await DDB.getPaymentProcessorToken(ctx.appCtx, {
        contactId: txnDetails.contactId,
        tokenId: txnDetails.tokenId
      });
      if (!tokenDetails.token) {
        const { card: apexxCardData } = await apexxModel.getPayment(
          ctx.appCtx,
          externalTransactionId,
          variables.paymentProcessorTransactionTypes[txnDetails.transactionType]
        );
        cardData = apexxCardData;
      }
      if (txnDetails.isConfirmed) {
        transactionInputs = {
          avsCheck: avsResponse[avsResult],
          cvvCheck: cvvResponse[cvvResult]
        };
        tokenInfo = {
          issuingCountry: issuerCountry,
          expiryMonth: card.expiry_month,
          expiryYear: formatYear(card.expiry_year)
        };
      } else {
        if (!txnDetails.locked) {
          transactionInputs = {
            avsCheck: avsResponse[avsResult],
            cvvCheck: cvvResponse[cvvResult]
          };
          tokenInfo = {
            issuingCountry: issuerCountry,
            expiryMonth: card.expiry_month,
            expiryYear: formatYear(card.expiry_year),
            token: tokenDetails.token || cardData.token,
            cardSaved: true
          };
          const { partnerId } = await userModel.getById(
            ctx.appCtx,
            txnDetails.contactId
          );
          const amount = amountMinusFee(txnDetails.amount, txnDetails.fee);
          await topUpPayment(
            ctx.appCtx,
            {
              accountId: txnDetails.accountId,
              amount,
              fee: txnDetails.fee,
              feePercent: txnDetails.feePercent,
              paymentProcessorTransactionId: paymentId
            },
            {
              contactId: txnDetails.contactId,
              partnerId
            }
          )
            .then(() => {
              transactionStatus = variables.processorTransactionStatus.COMPLETE;
            })
            .catch(() => {
              transactionStatus = variables.processorTransactionStatus.FAILED;
            });
          transactionInputs = {
            ...transactionInputs,
            hasLockValue: { locked: false },
            isConfirmed: true
          };
        } else {
          transactionInputs = {
            avsCheck: avsResponse[avsResult],
            cvvCheck: cvvResponse[cvvResult]
          };
          tokenInfo = {
            issuingCountry: issuerCountry,
            expiryMonth: card.expiry_month,
            expiryYear: formatYear(card.expiry_year),
            token: tokenDetails.token || cardData.token
          };
        }
      }
      transactionInputs = {
        ...transactionInputs,
        transactionStatus,
        hasLockValue: { locked: false }
      };
    } else if (variables.failedTransactionStatus.includes(status)) {
      transactionInputs = {
        transactionStatus: variables.processorTransactionStatus.FAILED,
        failureReason: reasonByCode(reasonCode),
        failureCode: reasonCode,
        avsCheck: avsResponse[avsResult],
        cvvCheck: cvvResponse[cvvResult],
        isConfirmed: true
      };
      tokenInfo = {
        issuingCountry: issuerCountry,
        expiryMonth: card.expiry_month,
        expiryYear: formatYear(card.expiry_year),
        cardSaved: false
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
          ...tokenInfo,
          cardNumber,
          bin: cardNumber.substring(0, binLength),
          cardLast4Digits: cardNumber.substr(
            cardNumber.length - cardLastDigitsLength
          ),
          paymentService: variables.paymentProcessorTransactionTypes.LOAD,
          cardCvvCheck: cvvResponse[cvvResult],
          cardAvsCheck: avsResponse[avsResult],
          cardType: `${card_brand}_${card_type}`,
          cardIssuer: issuer_name
        })
      );
      await SQS.sendMessageCRMUpdatePaymentTokenRecord(ctx.appCtx, {
        ...tokenInfo,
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
      transactionInputs
    );
    await SQS.sendMessageCRMUpdateProcessorTransaction(ctx.appCtx, {
      ...transactionInputs,
      transactionId: paymentId
    });
    return successResponse(ctx);
  } catch (error) {
    ctx.log.error(stringifySafe(error, null, stringifySpace));
    return successResponse(ctx);
  }
};

exports.processTokenReturn = async ctx => {
  const { origin } = ctx.query;
  try {
    let binData = {};
    const data = ctx.request.body;
    const { id: tokenId, contactId } = ctx.query;
    if (!data.card_number) {
      // token callback
      return successResponse(ctx);
    }
    const paymentSource = await DDB.getPaymentProcessorToken(ctx.appCtx, {
      contactId: contactId,
      tokenId: tokenId
    });

    if (data.status === variables.apexxStatus.CAPTURED) {
      paymentSource.bin = data.card_number.substring(0, 6);
      binData = await apexxModel.checkBIN(ctx.appCtx, {
        bin: paymentSource.bin,
        paymentType: variables.paymentProcessorTransactionTypes.LOAD
      });

      await DDB.updateCardToken(
        ctx.appCtx,
        { contactId, tokenId },
        removedFalsyAttribute({
          token: data.token,
          alias: `${binData.scheme}_${binData.type}`,
          cardNumber: data.card_number,
          expiryMonth: data.expiry_month,
          expiryYear: formatYear(data.expiry_year),
          cardScheme: binData.scheme,
          cardType:
            String(binData.scheme).toUpperCase() === "VISA"
              ? `${binData.scheme}_${binData.type}`
              : binData.scheme,
          isActive: true,
          defaultCard: false,
          issuingCountry: binData.issuer_country.alpha2,
          bin: paymentSource.bin,
          cardIssuer: binData.issuer,
          cardLast4Digits: data.card_number.substr(data.card_number.length - 4),
          cardCategory: binData.brand,
          cardSaved: true
        })
      );
      await SQS.sendMessageCRMCreatePaymentTokenRecord(ctx.appCtx, {
        token: data.token,
        tokenId,
        cardType:
          String(binData.scheme).toUpperCase() === "VISA"
            ? `${binData.scheme}_${binData.type}`
            : binData.scheme,
        cardNumber: data.card_number,
        expiryMonth: data.expiry_month,
        expiryYear: formatYear(data.expiry_year),
        contactId,
        paymentProcessorId: paymentSource.paymentProcessorId,
        issuingCountry: binData.issuer_country.alpha2,
        cardSaved: true
      });
      return ctx.response.redirect(
        `${origin}/onboarding/membership/card-verified?status=success&purpose=addCard`
      );
    }

    ctx.response.redirect(
      `${origin}/onboarding/membership/card-verified?status=failed&purpose=addCard`
    );
  } catch (error) {
    errorHandler(ctx, error);
    ctx.response.redirect(
      `${origin}/onboarding/membership/card-verified?status=failed&purpose=addCard`
    );
  }
};

exports.processTopupReturn = async ctx => {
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

    let redirectStatus = `success`;
    let tokenInfo = {};
    let transactionUpdateInputs = {};
    origin = paymentDetails.origin;

    if (status === variables.apexxStatus.CAPTURED) {
      if (paymentDetails.isConfirmed) {
        transactionUpdateInputs = {
          reference: externalTransactionId,
          externalTransactionId
        };
        tokenInfo = {
          token,
          cardNumber,
          expiryMonth: expiryMonth,
          expiryYear: formatYear(expiryYear)
        };
      } else {
        if (!paymentDetails.locked) {
          tokenInfo = {
            token,
            cardNumber,
            expiryMonth: expiryMonth,
            expiryYear: formatYear(expiryYear),
            cardSaved: true
          };
          transactionUpdateInputs = {
            reference: externalTransactionId,
            externalTransactionId
          };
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
            ctx.log.error(stringifySafe(error, null, stringifySpace));
          });
          if (!paymentLockFailed) {
            const { partnerId } = await userModel.getById(
              ctx.appCtx,
              paymentDetails.contactId
            );
            const amount = amountMinusFee(
              paymentDetails.amount,
              paymentDetails.fee
            );
            let creditStatus = "";
            await topUpPayment(
              ctx.appCtx,
              {
                accountId: paymentDetails.accountId,
                amount,
                fee: paymentDetails.fee,
                feePercent: paymentDetails.feePercent,
                paymentProcessorTransactionId: paymentId
              },
              {
                contactId: paymentDetails.contactId,
                partnerId
              }
            )
              .then(() => {
                creditStatus = variables.processorTransactionStatus.COMPLETE;
              })
              .catch(() => {
                creditStatus = variables.processorTransactionStatus.FAILED;
                redirectStatus = `failed`;
              });
            transactionUpdateInputs = {
              ...transactionUpdateInputs,
              transactionStatus: creditStatus,
              hasLockValue: { locked: false },
              isConfirmed: true
            };
          }
        } else {
          transactionUpdateInputs = {
            reference: externalTransactionId,
            externalTransactionId
          };
          tokenInfo = {
            token,
            cardNumber,
            expiryMonth: expiryMonth,
            expiryYear: formatYear(expiryYear)
          };
        }
      }
    } else if (variables.failedTransactionStatus.includes(status)) {
      redirectStatus = `failed`;
      transactionUpdateInputs = {
        reference: externalTransactionId,
        externalTransactionId,
        transactionStatus: variables.processorTransactionStatus.FAILED,
        isConfirmed: true
      };
      tokenInfo = {
        token,
        cardNumber,
        expiryMonth: expiryMonth,
        expiryYear: formatYear(expiryYear),
        cardSaved: false
      };
    }
    if (cardNumber) {
      await DDB.updateCardToken(
        ctx.appCtx,
        {
          contactId: paymentDetails.contactId,
          tokenId: paymentDetails.tokenId
        },
        removedFalsyAttribute({
          ...tokenInfo,
          cardNumber,
          bin: cardNumber.substring(0, binLength),
          cardLast4Digits: cardNumber.substr(
            cardNumber.length - cardLastDigitsLength
          ),
          paymentService: variables.paymentProcessorTransactionTypes.LOAD
        })
      );
      SQS.sendMessageCRMUpdatePaymentTokenRecord(ctx.appCtx, {
        ...tokenInfo,
        cardNumber,
        tokenId: paymentDetails.tokenId
      });
    }
    await DDB.updatePaymentItem(
      ctx.appCtx,
      {
        contactId: paymentDetails.contactId,
        paymentId: paymentId
      },
      transactionUpdateInputs
    );
    SQS.sendMessageCRMUpdateProcessorTransaction(ctx.appCtx, {
      ...transactionUpdateInputs,
      transactionId: paymentId
    });

    ctx.response.redirect(
      `${origin}/onboarding/membership/card-verified?status=${redirectStatus}&transactionId=${paymentId}`
    );
  } catch (error) {
    ctx.response.redirect(
      `${origin}/onboarding/membership/card-verified?status=failed&transactionId=${ctx.query.id}`
    );
  }
};
