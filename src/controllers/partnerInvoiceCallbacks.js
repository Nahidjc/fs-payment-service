const variables = require("../variables");
const CRM = require("../models/CRM");
const SQS = require("../models/SQS");
const stringifySafe = require("au-helpers").stringifySafe;
const { formatYear, successResponse } = require("../helpers");
const { reasonByCode } = require("../helpers/apexxErrorHandler");
const { getApexxCardIssuerCountry } = require("../helpers/getApexxCardIssuer");
const PartnerInvoice = require("../models/PartnerInvoice");

exports.processReturn = async ctx => {
  let origin;
  const { id: transactionId } = ctx.query;
  try {
    const {
      status,
      token,
      card_number: cardNumber,
      expiry_month: expiryMonth,
      expiry_year: expiryYear,
      _id: externalTransactionId
    } = ctx.request.body;
    const transactionDetails = await CRM.getPartnerInvoiceTransactionRecord(
      ctx.appCtx,
      transactionId
    );

    if (!Object.keys(transactionDetails).length) {
      ctx.log.error("No Transaction found", transactionId);
      ctx.response.redirect(
        `${origin}/onboarding/membership/card-verified?status=failed&transactionId=${transactionId}`
      );
    }
    origin = transactionDetails.origin;
    let redirectionStatus = "success",
      transactionUpdateInputs = {
        reference: externalTransactionId
      };

    if (variables.failedTransactionStatus.includes(status)) {
      redirectionStatus = "failed";
      transactionUpdateInputs = {
        ...transactionUpdateInputs,
        transactionStatus: variables.processorTransactionStatus.FAILED
      };
    } else if (status === variables.apexxStatus.CAPTURED) {
      transactionUpdateInputs = {
        ...transactionUpdateInputs,
        transactionStatus: variables.processorTransactionStatus.COMPLETE
      };
    }

    if (cardNumber) {
      transactionUpdateInputs = {
        ...transactionUpdateInputs,
        cardExpiry: `${expiryMonth}/${formatYear(expiryYear)}`,
        token,
        cardNumber
      };
    }
    await CRM.updatePartnerInvoiceTransactionRecord(
      ctx.appCtx,
      transactionId,
      transactionUpdateInputs
    );

    ctx.response.redirect(
      `${origin}/onboarding/membership/card-verified?status=${redirectionStatus}&transactionId=${transactionId}`
    );
  } catch (error) {
    ctx.response.redirect(
      `${origin}/onboarding/membership/card-verified?status=failed&transactionId=${transactionId}`
    );
  }
};

exports.processCallback = async ctx => {
  try {
    const {
      status,
      card,
      card_brand: cardBrand,
      card_type: cardType,
      reason_code: reasonCode,
      merchant_reference: transactionId,
      issuer_country
    } = ctx.request.body;

    const issuerCountry = getApexxCardIssuerCountry(card, issuer_country);

    const transactionDetails = await CRM.getPartnerInvoiceTransactionRecord(
      ctx.appCtx,
      transactionId
    );

    if (!Object.keys(transactionDetails).length) {
      ctx.log.error("No Transaction found", transactionId);
      return successResponse(ctx);
    }

    let transactionUpdateInputs = {},
      invoiceStatus = variables.invoiceStatus.DEBITED;

    if (card.card_number) {
      transactionUpdateInputs = {
        ...transactionUpdateInputs,
        cardType: `${cardBrand}_${cardType}`,
        token: card.token,
        cardNumber: card.card_number,
        issuingCountry: issuerCountry
      };
    }

    const invoiceDetails = await CRM.getInvoiceDetails(
      ctx.appCtx,
      transactionDetails.invoiceId
    );

    if (variables.failedTransactionStatus.includes(status)) {
      invoiceStatus = variables.invoiceStatus.PAYMENT_FAILED;
      transactionUpdateInputs = {
        ...transactionUpdateInputs,
        transactionStatus: variables.processorTransactionStatus.FAILED,
        failureReason: reasonByCode(reasonCode),
        failureCode: reasonCode
      };
      await CRM.updatePartnerInvoiceTransactionRecord(
        ctx.appCtx,
        transactionId,
        transactionUpdateInputs
      );
    } else if (
      String(status).toUpperCase() === variables.apexxStatus.CAPTURED
    ) {
      transactionUpdateInputs = {
        ...transactionUpdateInputs,
        transactionStatus: variables.processorTransactionStatus.COMPLETE
      };
      await CRM.updatePartnerInvoiceTransactionRecord(
        ctx.appCtx,
        transactionId,
        transactionUpdateInputs
      );

      if (
        String(invoiceDetails.invoiceStatus).toUpperCase() ===
        variables.invoiceStatus.PROCESSING
      ) {
        await PartnerInvoice.partnerInvoiceSettlement(ctx.appCtx, {
          partnerId: invoiceDetails.partnerId,
          transactionId,
          invoiceId: transactionDetails.invoiceId,
          paymentAmount: transactionDetails.amount,
          paymentCurrency: transactionDetails.currencyCode
        }).catch(error => {
          ctx.log.error(stringifySafe(error, null, variables.stringifySpace));
        });
      }
    }

    await CRM.updatePartnerInvoice(ctx.appCtx, transactionDetails.invoiceId, {
      invoiceStatus
    });

    await PartnerInvoice.invokePartnerInvoiceWebhook(
      ctx.appCtx,
      invoiceDetails.webhookUrl,
      {
        invoiceId: invoiceDetails.invoiceId,
        invoiceNumber: invoiceDetails.invoiceNumber,
        reference: invoiceDetails.reference,
        amount: invoiceDetails.amount,
        currency: invoiceDetails.currency,
        status:
          invoiceStatus === variables.invoiceStatus.DEBITED
            ? "success"
            : "failed"
      }
    ).catch(error => {
      ctx.log.error(stringifySafe(error, null, variables.stringifySpace));
    });

    SQS.sendPartnerInvoicePaymentNotification(ctx.appCtx, {
      invoiceId: invoiceDetails.invoiceId,
      transactionId,
      status:
        invoiceStatus === variables.invoiceStatus.DEBITED ? "success" : "failed"
    });

    return successResponse(ctx);
  } catch (error) {
    ctx.log.error(stringifySafe(error, null, variables.stringifySpace));
    return successResponse(ctx);
  }
};

exports.processStripePartnerInvoiceCallback = async ctx => {
  try {
    const { type, data, paymentDetails } = ctx.request.body;
    const {
      id: chargeId,
      captured,
      payment_intent: paymentIntentId,
      failure_code: failureCode,
      failure_message: failureMessage,
      outcome = {},
      metadata = {}
    } = data.object;
    const { transactionId } = metadata;
    const invoiceDetails = await CRM.getInvoiceDetails(
      ctx.appCtx,
      paymentDetails.invoiceId
    );
    if (
      String(paymentDetails.transactionStatus).toUpperCase() ===
      variables.invoicePaymentTransactionStatus.PENDING
    ) {
      let transactionUpdateInputs;
      let invoiceStatus;
      switch (type) {
        case variables.stripeCallbackTypes.CHARGE_SUCCEEDED:
          if (captured) {
            transactionUpdateInputs = {
              transactionStatus:
                variables.invoicePaymentTransactionStatus.COMPLETE,
              chargeId
            };
            await CRM.updatePartnerInvoiceTransactionRecord(
              ctx.appCtx,
              transactionId,
              transactionUpdateInputs
            );
            await CRM.updatePartnerInvoice(
              ctx.appCtx,
              paymentDetails.invoiceId,
              {
                invoiceStatus: variables.invoiceStatus.DEBITED,
                paymentDateTime: new Date().toISOString(),
                paymentAmount: paymentDetails.amount
              }
            );
            invoiceStatus = variables.invoiceStatus.DEBITED;
          } else {
            transactionUpdateInputs = {
              transactionStatus:
                variables.invoicePaymentTransactionStatus.FAILED,
              chargeId,
              failureReason: "Incomplete capture"
            };
            await CRM.updatePartnerInvoiceTransactionRecord(
              ctx.appCtx,
              transactionId,
              transactionUpdateInputs
            );
            await CRM.updatePartnerInvoice(
              ctx.appCtx,
              paymentDetails.invoiceId,
              {
                invoiceStatus: variables.invoiceStatus.PAYMENT_FAILED
              }
            );
            invoiceStatus = variables.invoiceStatus.PAYMENT_FAILED;
          }
          await PartnerInvoice.sendNotification(ctx, {
            ...invoiceDetails,
            updatedStatus: invoiceStatus
          });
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
            transactionStatus: variables.invoicePaymentTransactionStatus.FAILED,
            chargeId,
            failureCode: [failureCode, reason].join(";"),
            failureReason: [
              failureMessage,
              networkStatus,
              type,
              sellerMessage
            ].join(";"),
            isConfirmed: true
          };
          await CRM.updatePartnerInvoiceTransactionRecord(
            ctx.appCtx,
            transactionId,
            transactionUpdateInputs
          );
          await CRM.updatePartnerInvoice(ctx.appCtx, paymentDetails.invoiceId, {
            invoiceStatus: variables.invoiceStatus.PAYMENT_FAILED
          });
          invoiceStatus = variables.invoiceStatus.PAYMENT_FAILED;
          await PartnerInvoice.sendNotification(ctx, {
            ...invoiceDetails,
            updatedStatus: invoiceStatus
          });          
          break;
        default:
          ctx.log.info(
            stringifySafe(
              { type: ctx.request.body.type, data },
              null,
              variables.toFixedDecimalDigit
            )
          );
      }
      
    }
    ctx.response.ok({}, "Callback successfully processed");
  } catch (error) {
    ctx.log.info(stringifySafe(error, null, variables.toFixedDecimalDigit));
    ctx.response.ok({}, "");
  }
};