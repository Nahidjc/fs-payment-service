const stringifySafe = require("au-helpers").stringifySafe;
const { removedFalsyAttribute } = require("au-helpers").objectHelpers;

const variables = require("../variables");
const DDB = require("../models/DDB");
const SQS = require("../models/SQS");
const CRMModel = require("../models/CRM");
const userModel = require("../models/User");
const {
  reasonByCode,
  cvvResponse,
  avsResponse
} = require("../helpers/apexxErrorHandler");
const { successResponse, formatYear } = require("../helpers/index");
const { getApexxCardIssuerCountry } = require("../helpers/getApexxCardIssuer");

exports.processCallback = async ctx => {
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
    card
  } = ctx.request.body;
  try {
    const issuerCountry = getApexxCardIssuerCountry(card, issuer_country);

    const txnDetails = await DDB.getPaymentItemByPaymentId(
      ctx.appCtx,
      paymentId
    );
    if(!Object.keys(txnDetails).length) {
      ctx.log.error("No Transaction found");
      return successResponse(ctx);
    }
    if (txnDetails.transactionStatus === variables.apexxStatus.CAPTURED) {
      return successResponse(ctx);
    }
    const failedTransactionStatus = [
      variables.apexxStatus.CANCELLED,
      variables.apexxStatus.DECLINED,
      variables.apexxStatus.FAILED
    ];
    let transactionInputs;
    let cardSaved = false;
    if (failedTransactionStatus.includes(status)) {
      transactionInputs = {
        avsCheck: avsResponse[avsResult],
        cvvCheck: cvvResponse[cvvResult],
        isConfirmed: true,
        transactionStatus: variables.processorTransactionStatus.FAILED,
        failureReason: reasonByCode(reasonCode),
        failureCode: reasonCode
      };
    } else if (status === variables.apexxStatus.CAPTURED) {
      transactionInputs = {
        avsCheck: avsResponse[avsResult],
        cvvCheck: cvvResponse[cvvResult],
        isConfirmed: true,
        transactionStatus: variables.processorTransactionStatus.COMPLETE
      };
      cardSaved = true;
    }
    if (card.card_number) {
      const binLength = 6;
      const cardLastDigitsLength = 4;
      const bin = card.card_number.substring(0, binLength);
      const tokenData = {
        tokenId: txnDetails.tokenId,
        cardType:
          String(card_brand).toUpperCase() === "VISA"
            ? `${card_brand}_${card_type}`
            : card_brand,
        issuingCountry: issuerCountry,
        cardNumber: card.card_number,
        expiryMonth: card.expiry_month,
        expiryYear: formatYear(card.expiry_year),
        contactId: txnDetails.contactId,
        paymentProcessorId: txnDetails.paymentProcessorId,
        cardSaved
      };
      await DDB.createCardToken(
        ctx.appCtx,
        removedFalsyAttribute({
          ...tokenData,
          paymentService: variables.paymentProcessorTransactionTypes.LOAD,
          cardCvvCheck: cvvResponse[cvvResult],
          cardAvsCheck: avsResponse[avsResult],
          cardIssuer: issuer_name,
          paymentProcessor: txnDetails.paymentProcessor,
          bin,
          cardLast4Digits: card.card_number.substr(
            card.card_number.length - cardLastDigitsLength
          )
        })
      )
      .then(async () => {
        await CRMModel.createPaymentTokenRecord(ctx.appCtx, tokenData);
      })
      .catch(async (error) => {
        if (error.code === "ConditionalCheckFailedException") {
          await DDB.updateCardToken(
            ctx.appCtx,
            {
              contactId: txnDetails.contactId,
              tokenId: txnDetails.tokenId
            },
            removedFalsyAttribute({
              paymentService: variables.paymentProcessorTransactionTypes.LOAD,
              cardCvvCheck: cvvResponse[cvvResult],
              cardAvsCheck: avsResponse[avsResult],
              cardType: `${card_brand}_${card_type}`,
              cardIssuer: issuer_name,
              issuingCountry: issuerCountry
            })
          );
          SQS.sendMessageCRMUpdatePaymentTokenRecord(ctx.appCtx, {
            cardType:
              String(card_brand).toUpperCase() === "VISA"
                ? `${card_brand}_${card_type}`
                : card_brand,
            issuingCountry: issuerCountry,
            tokenId: txnDetails.tokenId
          });
        }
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
    ctx.log.error(stringifySafe(error, null, 2));
    return successResponse(ctx);
  }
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

    const paymentDetails = await DDB.getPaymentItemByPaymentId(
      ctx.appCtx,
      paymentId
    );
    if(!Object.keys(paymentDetails).length) {
      ctx.log.error("No Transaction found");
      ctx.response.redirect(
        `${origin}/onboarding/membership/card-verified?status=failed&transactionId=${paymentId}`
      );
    }
    origin = paymentDetails.origin;
    const { partnerId } = await userModel.getById(
      ctx.appCtx,
      paymentDetails.contactId
    );
    let transactionStatus;
    let redirectStatus = `success`;
    let cardSaved = false;

    if (
      !cardNumber ||
      status === variables.apexxStatus.FAILED ||
      status === variables.apexxStatus.DECLINED ||
      status === variables.apexxStatus.CANCELLED
    ) {
      transactionStatus = variables.processorTransactionStatus.FAILED;
      redirectStatus = `failed`;
    } else if (status === variables.apexxStatus.CAPTURED) {
      transactionStatus = variables.processorTransactionStatus.COMPLETE;
      cardSaved = true;
    }
    const transactionUpdateInputs = {
      isConfirmed: true,
      reference: externalTransactionId,
      externalTransactionId,
      transactionStatus
    };

    if (cardNumber) {
      const binLength = 6;
      const cardLastDigitsLength = 4;
      const bin = cardNumber.substring(0, binLength);
      const tokenData = {
        token,
        tokenId: paymentDetails.tokenId,
        contactId: paymentDetails.contactId,
        paymentProcessorId: paymentDetails.paymentProcessorId,
        cardSaved,
        cardNumber,
        expiryMonth: expiryMonth,
        expiryYear: formatYear(expiryYear)
      };
      await DDB.createCardToken(
        ctx.appCtx,
        removedFalsyAttribute({
          ...tokenData,
          partnerId,
          bin,
          paymentProcessor: paymentDetails.paymentProcessor,
          defaultCard: false,
          cardLast4Digits: cardNumber.substr(cardNumber.length - cardLastDigitsLength),
          isActive: true,
        })
      )
      .then(async () => {
        await CRMModel.createPaymentTokenRecord(ctx.appCtx, tokenData);
      })
      .catch(async (error) => {
        if (error.code === "ConditionalCheckFailedException") {
          await DDB.updateCardToken(
            ctx.appCtx,
            {
              contactId: paymentDetails.contactId,
              tokenId: paymentDetails.tokenId
            },
            removedFalsyAttribute({
              token,
              partnerId
            })
          );
          SQS.sendMessageCRMUpdatePaymentTokenRecord(ctx.appCtx, {
            token,
            tokenId: paymentDetails.tokenId
          });
        }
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
