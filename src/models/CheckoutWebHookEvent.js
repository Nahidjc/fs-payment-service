const DDB = require("../models/DDB");
const SQS = require("../models/SQS");

exports.declinedEvent = async (
  appCtx,
  {
    data,
    getTransaction,
    paymentSource,
    paymentProcessorTransactionId,
    transactionStatus,
    isConfirmed
  }
) => {
  const transactionInputs = {
    transactionStatus,
    failureReason: data.response_summary,
    failureCode: data.response_code,
    reference: data.id,
    avsCheck: paymentSource.avs_check || null,
    isConfirmed
  };

  await DDB.updatePaymentItem(
    appCtx,
    {
      contactId: getTransaction.contactId,
      paymentId: paymentProcessorTransactionId
    },
    transactionInputs
  );
  SQS.sendMessageCRMUpdateProcessorTransaction(appCtx, {
    ...transactionInputs,
    transactionId: paymentProcessorTransactionId
  });

  return true;
};

exports.voidEvent = async (
  appCtx,
  { getTransaction, paymentProcessorTransactionId, transactionStatus }
) => {
  await DDB.updatePaymentItem(
    appCtx,
    {
      contactId: getTransaction.contactId,
      paymentId: paymentProcessorTransactionId
    },
    {
      transactionStatus
    }
  );
  SQS.sendMessageCRMUpdateProcessorTransaction(appCtx, {
    transactionStatus,
    reason: getTransaction.reason,
    transactionId: paymentProcessorTransactionId
  });

  return true;
};
