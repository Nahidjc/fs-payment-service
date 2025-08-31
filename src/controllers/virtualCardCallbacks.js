const { removedFalsyAttribute } = require("au-helpers").objectHelpers;
const stringifySafe = require("au-helpers").stringifySafe;
const variables = require("../variables");
const DDB = require("../models/DDB");
const SQS = require("../models/SQS");
const { topUpPayment } = require("../models/TopUp");
const userModel = require("../models/User");
const apexxModel = require("../models/Apexx");
const virtualCardModel = require("../models/VirtualCard");
const {
  reasonByCode,
  cvvResponse,
  avsResponse
} = require("../helpers/apexxErrorHandler");
const amountMinusFee = require("../helpers/getAmount").amountMinusFee;
const { formatYear } = require("../helpers");
const { getAvsAndCvcCheck } = require("../utilities/stripePaymentProcessors");
const { updatePaymentItemInDdbAndCrm } = require("../models/Common");
const UserModel = require("../models/User");
const { getApexxCardIssuerCountry } = require("../helpers/getApexxCardIssuer");

const errorResponse = ctx => {
  ctx.status = 400;
  ctx.body = "";
};
const successResponse = ctx => {
  ctx.status = 200;
  ctx.body = "";
};

exports.processActivateReturn = async ctx => {
  let origin;
  try {
    const {
      card_number: cardNumber,
      expiry_month: expiryMonth,
      expiry_year: expiryYear,
      _id: externalTransactionId,
      status,
      token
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
    let tokenInfo = {};
    let redirectStatus = `success`;
    let transactionUpdateInputs = {};
    if (status === variables.apexxStatus.CAPTURED) {
      if (paymentDetails.isConfirmed) {
        tokenInfo = {
          token,
          cardNumber,
          expiryMonth: expiryMonth,
          expiryYear: formatYear(expiryYear)
        };
        transactionUpdateInputs = {
          reference: externalTransactionId,
          externalTransactionId
        };
      } else {
        if (!paymentDetails.locked) {
          transactionUpdateInputs = {
            reference: externalTransactionId,
            externalTransactionId
          };
          tokenInfo = {
            token,
            cardNumber,
            expiryMonth: expiryMonth,
            expiryYear: formatYear(expiryYear),
            cardSaved: true
          };
          let paymentLockFailed = false;
          await DDB.updatePaymentItem(
            ctx.appCtx,
            {
              contactId: paymentDetails.contactId,
              paymentId: paymentId
            },
            {
              transactionStatus: variables.processorTransactionStatus.CAPTURED,
              hasLockValue: { locked: true }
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
            const amount = amountMinusFee(
              paymentDetails.amount,
              paymentDetails.fee
            );
            let creditStatus = "";
            await topUpPayment(
              ctx.appCtx,
              {
                accountId: paymentDetails.accountId,
                paymentProcessorTransactionId: paymentId,
                amount,
                fee: paymentDetails.fee,
                feePercent: paymentDetails.feePercent
              },
              {
                contactId: paymentDetails.contactId,
                partnerId
              }
            )
              .then(async () => {
                creditStatus = variables.processorTransactionStatus.COMPLETE;
                await virtualCardModel.activateVirtualCard(ctx.appCtx, {
                  contactId: paymentDetails.contactId,
                  partnerId,
                  accountId: paymentDetails.accountId
                });
              })
              .catch(() => {
                creditStatus = variables.processorTransactionStatus.FAILED;
                redirectStatus = `failed`;
              });
            transactionUpdateInputs = {
              ...transactionUpdateInputs,
              hasLockValue: { locked: false },
              transactionStatus: creditStatus,
              isConfirmed: true
            };
          }
        } else {
          tokenInfo = {
            token,
            cardNumber,
            expiryMonth: expiryMonth,
            expiryYear: formatYear(expiryYear)
          };
          transactionUpdateInputs = {
            reference: externalTransactionId,
            externalTransactionId
          };
        }
      }
    } else if (variables.failedTransactionStatus.includes(status)) {
      redirectStatus = `failed`;
      tokenInfo = {
        token,
        cardNumber,
        expiryMonth: expiryMonth,
        expiryYear: formatYear(expiryYear),
        cardSaved: false
      };
      transactionUpdateInputs = {
        reference: externalTransactionId,
        externalTransactionId,
        transactionStatus: variables.processorTransactionStatus.FAILED,
        isConfirmed: true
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
          cardLast4Digits: cardNumber.substr(
            cardNumber.length - variables.cardLastDigitsLength
          ),
          cardNumber,
          bin: cardNumber.substring(0, variables.binLength),
          paymentService: variables.paymentProcessorTransactionTypes.LOAD
        })
      );
      SQS.sendMessageCRMUpdatePaymentTokenRecord(ctx.appCtx, {
        ...tokenInfo,
        tokenId: paymentDetails.tokenId,
        cardNumber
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

exports.processActivateCallback = async ctx => {
  const {
    avs_result: avsResult,
    cvv_result: cvvResult,
    status,
    merchant_reference: paymentId,
    reason_code: reasonCode,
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
    let tokenInfo = {};
    let transactionInputs = {};
    if (status === variables.apexxStatus.CAPTURED) {
      let cardData = {};
      const tokenDetails = await DDB.getPaymentProcessorToken(ctx.appCtx, {
        contactId: txnDetails.contactId,
        tokenId: txnDetails.tokenId
      });
      if (!tokenDetails.token) {
        const { card: apexxCardDetails } = await apexxModel.getPayment(
          ctx.appCtx,
          externalTransactionId,
          variables.paymentProcessorTransactionTypes[txnDetails.transactionType]
        );
        cardData = apexxCardDetails;
      }
      if (txnDetails.isConfirmed) {
        transactionInputs = {
          cvvCheck: cvvResponse[cvvResult],
          avsCheck: avsResponse[avsResult]
        };
        tokenInfo = {
          issuingCountry: issuerCountry,
          expiryMonth: card.expiry_month,
          expiryYear: formatYear(card.expiry_year)
        };
      } else {
        if (!txnDetails.locked) {
          tokenInfo = {
            issuingCountry: issuerCountry,
            expiryMonth: card.expiry_month,
            expiryYear: formatYear(card.expiry_year),
            token: tokenDetails.token || cardData.token,
            cardSaved: true
          };
          transactionInputs = {
            avsCheck: avsResponse[avsResult],
            cvvCheck: cvvResponse[cvvResult]
          };
          let paymentLockFailed = false;
          await DDB.updatePaymentItem(
            ctx.appCtx,
            {
              contactId: txnDetails.contactId,
              paymentId: paymentId
            },
            {
              transactionStatus: variables.processorTransactionStatus.CAPTURED,
              hasLockValue: { locked: true }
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
          const amount = amountMinusFee(txnDetails.amount, txnDetails.fee);
          let creditStatus = "";
          await topUpPayment(
            ctx.appCtx,
            {
              accountId: txnDetails.accountId,
              paymentProcessorTransactionId: paymentId,
              amount,
              fee: txnDetails.fee,
              feePercent: txnDetails.feePercent
            },
            {
              contactId: txnDetails.contactId,
              partnerId
            }
          )
            .then(async () => {
              creditStatus = variables.processorTransactionStatus.COMPLETE;
              await virtualCardModel.activateVirtualCard(ctx.appCtx, {
                contactId: txnDetails.contactId,
                partnerId,
                accountId: txnDetails.accountId
              });
            })
            .catch(() => {
              creditStatus = variables.processorTransactionStatus.FAILED;
            });
          transactionInputs = {
            ...transactionInputs,
            isConfirmed: true,
            transactionStatus: creditStatus,
            hasLockValue: { locked: false }
          };
        } else {
          tokenInfo = {
            issuingCountry: issuerCountry,
            expiryMonth: card.expiry_month,
            expiryYear: formatYear(card.expiry_year),
            token: tokenDetails.token || cardData.token
          };
          transactionInputs = {
            avsCheck: avsResponse[avsResult],
            cvvCheck: cvvResponse[cvvResult]
          };
        }
      }
    } else if (variables.failedTransactionStatus.includes(status)) {
      tokenInfo = {
        issuingCountry: issuerCountry,
        expiryMonth: card.expiry_month,
        expiryYear: formatYear(card.expiry_year),
        cardSaved: false
      };
      transactionInputs = {
        transactionStatus: variables.processorTransactionStatus.FAILED,
        failureReason: reasonByCode(reasonCode),
        failureCode: reasonCode,
        avsCheck: avsResponse[avsResult],
        cvvCheck: cvvResponse[cvvResult],
        isConfirmed: true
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
          paymentService: variables.paymentProcessorTransactionTypes.LOAD,
          cardNumber,
          bin: cardNumber.substring(0, variables.binLength),
          cardLast4Digits: cardNumber.substr(
            cardNumber.length - variables.cardLastDigitsLength
          ),
          cardCvvCheck: cvvResponse[cvvResult],
          cardAvsCheck: avsResponse[avsResult],
          cardType: `${card_brand}_${card_type}`,
          cardIssuer: issuer_name
        })
      );
      SQS.sendMessageCRMUpdatePaymentTokenRecord(ctx.appCtx, {
        ...tokenInfo,
        cardType:
          String(card_brand).toUpperCase() === "VISA"
            ? `${card_brand}_${card_type}`
            : card_brand,
        cardNumber,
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
    SQS.sendMessageCRMUpdateProcessorTransaction(ctx.appCtx, {
      ...transactionInputs,
      transactionId: paymentId
    });
    return successResponse(ctx);
  } catch (error) {
    ctx.log.error(stringifySafe(error, null, variables.stringifySpace));
    return successResponse(ctx);
  }
};

exports.processCreateReturn = async ctx => {
  const { id: paymentId } = ctx.query;
  let origin;
  try {
    const {
      card_number: cardNumber,
      expiry_month: expiryMonth,
      expiry_year: expiryYear,
      _id: externalTransactionId,
      status,
      token
    } = ctx.request.body;
    const paymentDetails = await DDB.getPaymentItemByPaymentId(
      ctx.appCtx,
      paymentId
    );
    if (!Object.keys(paymentDetails).length) {
      ctx.log.error("No Transaction found", paymentId);
      return ctx.response.redirect(
        `${origin}/onboarding/membership/card-verified?status=failed&transactionId=${paymentId}`
      );
    }
    origin = paymentDetails.origin;
    let transactionUpdateInputs = {};
    let tokenInfo = {};
    let redirectStatus = `success`;
    if (status === variables.apexxStatus.CAPTURED) {
      if (!paymentDetails.locked) {
        tokenInfo = {
          cardNumber,
          expiryMonth: expiryMonth,
          expiryYear: formatYear(expiryYear),
          cardSaved: true,
          token
        };
        transactionUpdateInputs = {
          externalTransactionId,
          reference: externalTransactionId
        };
        let paymentLockFailed = false;
        await DDB.updatePaymentItem(
          ctx.appCtx,
          {
            paymentId: paymentId,
            contactId: paymentDetails.contactId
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
          await virtualCardModel.createVirtualCard(ctx.appCtx, {
            contactId: paymentDetails.contactId,
            partnerId,
            currencyCode: paymentDetails.virtualCardCurrency
          });
          transactionUpdateInputs = {
            ...transactionUpdateInputs,
            hasLockValue: { locked: false },
            transactionStatus: variables.processorTransactionStatus.COMPLETE,
            isConfirmed: true
          };
        }
      } else {
        transactionUpdateInputs = {
          externalTransactionId,
          reference: externalTransactionId
        };
        tokenInfo = {
          cardNumber,
          expiryMonth: expiryMonth,
          expiryYear: formatYear(expiryYear),
          token
        };
      }
    } else if (variables.failedTransactionStatus.includes(status)) {
      redirectStatus = `failed`;
      transactionUpdateInputs = {
        transactionStatus: variables.processorTransactionStatus.FAILED,
        isConfirmed: true,
        reference: externalTransactionId,
        externalTransactionId
      };
      tokenInfo = {
        cardNumber,
        expiryMonth: expiryMonth,
        expiryYear: formatYear(expiryYear),
        cardSaved: false,
        token
      };
    }
    if (cardNumber) {
      await DDB.updateCardToken(
        ctx.appCtx,
        {
          tokenId: paymentDetails.tokenId,
          contactId: paymentDetails.contactId
        },
        removedFalsyAttribute({
          ...tokenInfo,
          cardLast4Digits: cardNumber.substr(
            cardNumber.length - variables.cardLastDigitsLength
          ),
          cardNumber,
          bin: cardNumber.substring(0, variables.binLength),
          paymentService: variables.paymentProcessorTransactionTypes.CREATE_VIRTUAL_CARD
        })
      );
      SQS.sendMessageCRMUpdatePaymentTokenRecord(ctx.appCtx, {
        ...tokenInfo,
        tokenId: paymentDetails.tokenId,
        cardNumber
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

    return ctx.response.redirect(
      `${origin}/onboarding/membership/card-verified?status=${redirectStatus}&transactionId=${paymentId}`
    );
  } catch (error) {
    return ctx.response.redirect(
      `${origin}/onboarding/membership/card-verified?status=failed&transactionId=${paymentId}`
    );
  }
};

exports.processCreateCallback = async ctx => {
  const {
    card_brand,
    card_type,
    issuer_name,
    issuer_country,
    card,
    avs_result: avsResult,
    cvv_result: cvvResult,
    status,
    _id: externalTransactionId,
    merchant_reference: paymentId,
    reason_code: reasonCode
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
    let tokenInfo = {};
    const cardNumber = card.card_number;
    if (status === variables.apexxStatus.CAPTURED) {
      const tokenDetails = await DDB.getPaymentProcessorToken(ctx.appCtx, {
        tokenId: txnDetails.tokenId,
        contactId: txnDetails.contactId
      });
      let cardData = {};
      if (!tokenDetails.token) {
        const { card: apexxCardDetails } = await apexxModel.getPayment(
          ctx.appCtx,
          externalTransactionId,
          variables.paymentProcessorTransactionTypes[txnDetails.transactionType]
        );
        cardData = apexxCardDetails;
      }
      if (txnDetails.isConfirmed) {
        tokenInfo = {
          expiryMonth: card.expiry_month,
          expiryYear: formatYear(card.expiry_year),
          issuingCountry: issuerCountry
        };
        transactionInputs = {
          avsCheck: avsResponse[avsResult],
          cvvCheck: cvvResponse[cvvResult]
        };
      } else {
        if (!txnDetails.locked) {
          transactionInputs = {
            cvvCheck: cvvResponse[cvvResult],
            avsCheck: avsResponse[avsResult]
          };
          tokenInfo = {
            expiryMonth: card.expiry_month,
            expiryYear: formatYear(card.expiry_year),
            token: tokenDetails.token || cardData.token,
            issuingCountry: issuerCountry,
            cardSaved: true
          };
          let paymentLockFailed = false;
          await DDB.updatePaymentItem(
            ctx.appCtx,
            {
              paymentId: paymentId,
              contactId: txnDetails.contactId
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
          await virtualCardModel.createVirtualCard(ctx.appCtx, {
            contactId: txnDetails.contactId,
            partnerId,
            currencyCode: txnDetails.virtualCardCurrency
          });
          transactionInputs = {
            ...transactionInputs,
            isConfirmed: true,
            hasLockValue: { locked: false },
            transactionStatus: variables.processorTransactionStatus.COMPLETE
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
    } else if (variables.failedTransactionStatus.includes(status)) {
      transactionInputs = {
        avsCheck: avsResponse[avsResult],
        cvvCheck: cvvResponse[cvvResult],
        isConfirmed: true,
        transactionStatus: variables.processorTransactionStatus.FAILED,
        failureReason: reasonByCode(reasonCode),
        failureCode: reasonCode
      };
      tokenInfo = {
        expiryMonth: card.expiry_month,
        expiryYear: formatYear(card.expiry_year),
        cardSaved: false,
        issuingCountry: issuerCountry
      };
    }
    if (cardNumber) {
      await DDB.updateCardToken(
        ctx.appCtx,
        {
          tokenId: txnDetails.tokenId,
          contactId: txnDetails.contactId
        },
        removedFalsyAttribute({
          ...tokenInfo,
          cardCvvCheck: cvvResponse[cvvResult],
          cardAvsCheck: avsResponse[avsResult],
          cardType: `${card_brand}_${card_type}`,
          cardIssuer: issuer_name,
          paymentService: variables.paymentProcessorTransactionTypes.CREATE_VIRTUAL_CARD,
          cardNumber,
          bin: cardNumber.substring(0, variables.binLength),
          cardLast4Digits: cardNumber.substr(
            cardNumber.length - variables.cardLastDigitsLength
          )
        })
      );
      SQS.sendMessageCRMUpdatePaymentTokenRecord(ctx.appCtx, {
        ...tokenInfo,
        cardNumber,
        tokenId: txnDetails.tokenId,
        cardType:
          String(card_brand).toUpperCase() === "VISA"
            ? `${card_brand}_${card_type}`
            : card_brand
      });
    }
    SQS.sendMessageCRMUpdateProcessorTransaction(ctx.appCtx, {
      ...transactionInputs,
      transactionId: paymentId
    });
    await DDB.updatePaymentItem(
      ctx.appCtx,
      {
        paymentId: paymentId,
        contactId: txnDetails.contactId
      },
      transactionInputs
    );
    return successResponse(ctx);
  } catch (error) {
    ctx.log.error(stringifySafe(error, null, variables.stringifySpace));
    return successResponse(ctx);
  }
};

exports.processStripeVirtualCardCreateCallbacks = async ctx => {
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
    const { avsCheck, cvcCheck } = getAvsAndCvcCheck(paymentMethodDetails);

    if (!paymentDetails.isConfirmed) {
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
            const { partnerId } = await UserModel.getById(
              ctx.appCtx,
              paymentDetails.contactId
            );
            let transactionStatus, cardSaved;
            await virtualCardModel.createVirtualCard(ctx.appCtx, {
              contactId: paymentDetails.contactId,
              partnerId,
              currencyCode: paymentDetails.virtualCardCurrency
            })
              .then(async () => {
                cardSaved = true;
                transactionStatus = variables.processorTransactionStatus.COMPLETE;
              })
              .catch(() => {
                cardSaved = false;
                transactionStatus = variables.processorTransactionStatus.FAILED;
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
                cvcCheck,
                avsCheck,
                isConfirmed: true
              }
            );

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
            await updatePaymentItemInDdbAndCrm(
              ctx.appCtx,
              {
                contactId: paymentDetails.contactId,
                paymentId: transactionId
              },
              {
                transactionStatus: variables.processorTransactionStatus.FAILED,
                chargeId,
                failureReason: "Incomplete capture",
                cvcCheck,
                avsCheck,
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
              chargeId,
              transactionStatus: variables.processorTransactionStatus.FAILED,
              failureReason: [
                failureMessage,
                networkStatus,
                type,
                sellerMessage
              ].join(";"),
              failureCode: [failureCode, reason].join(";"),
              cvcCheck,
              avsCheck,
              isConfirmed: true
            }
          );
          break;

        default:
          ctx.log.info(stringifySafe({ type, data }, null, variables.stringifySpace));
      }
    }
    ctx.response.ok({}, "Virtual card create callback successfully processed");
  } catch (error) {
    ctx.log.info(stringifySafe(error, null, variables.stringifySpace));
    ctx.response.ok({}, "");
  }
};
