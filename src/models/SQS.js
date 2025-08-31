"use strict";

const variables = require("../variables");
const { SqsClient } = require("au-helpers").client;

const sqs = new SqsClient({
  region: variables.awsRegion,
  queueUrl: variables.paymentServiceWorkerSQSUrl
});
const fsTxWorkerSQS = new SqsClient({
  region: variables.awsRegion,
  queueUrl: variables.fsTxServiceWorkerSQSUrl
});

exports.sendMessageCRMUpdateProcessorTransaction = (appCtx, messageBody) => {
  return sqs.sendMessage(
    appCtx,
    "CRM_UPDATE_PROCESSOR_TRANSACTION",
    variables.serviceName,
    JSON.stringify(messageBody)
  );
};

exports.updateRemittanceRecordInCRM = (appCtx, messageBody) => {
  return sqs.sendMessage(
    appCtx,
    "UPDATE_REMITTANCE_RECORD_CRM",
    variables.serviceName,
    JSON.stringify(messageBody)
  );
};

exports.sendMessageCRMCreateProcessorTransaction = (appCtx, messageBody) => {
  return sqs.sendMessage(
    appCtx,
    "CRM_CREATE_PROCESSOR_TRANSACTION",
    variables.serviceName,
    JSON.stringify(messageBody)
  );
};

exports.refundPendingRemittanceRequest = (appCtx, messageBody) => {
  return sqs.sendMessage(
    appCtx,
    "REFUND_PENDING_REMITTANCE_REQUEST",
    variables.serviceName,
    JSON.stringify(messageBody)
  );
};

exports.updateCardTokenItems = (appCtx, messageBody) => {
  return sqs.sendMessage(
    appCtx,
    "UPDATE_CARD_TOKEN_ITEMS",
    variables.serviceName,
    JSON.stringify(messageBody)
  );
};

exports.sendMessageCRMCreatePaymentTokenRecord = (appCtx, messageBody) => {
  return sqs.sendMessage(
    appCtx,
    "CRM_CREATE_PAYMENT_PROCESSOR_TOKEN",
    variables.serviceName,
    JSON.stringify(messageBody)
  );
};

exports.updateRemittanceStatus = (appCtx, messageBody) => {
  return sqs.sendMessage(
    appCtx,
    "UPDATE_REMITTANCE_STATUS",
    variables.serviceName,
    JSON.stringify(messageBody)
  );
};

exports.sendMessageCRMUpdatePaymentTokenRecord = (appCtx, messageBody) => {
  return sqs.sendMessage(
    appCtx,
    "CRM_UPDATE_PAYMENT_PROCESSOR_TOKEN",
    variables.serviceName,
    JSON.stringify(messageBody)
  );
};

exports.sendMessageProcessTxMonitoringRequest = (
  appCtx,
  messageBody
) => {
  return sqs.sendMessage(
    appCtx,
    "PROCESS_CHECKOUT_TX_MONITORING_REQUEST",
    variables.serviceName,
    JSON.stringify(messageBody)
  );
};
exports.sendMessageTxMonitoringRequest = (
  appCtx,
  messageBody
) => {
  return sqs.sendMessage(
    appCtx,
    "PROCESS_TX_MONITORING_REQUEST",
    variables.serviceName,
    JSON.stringify(messageBody)
  );
};

exports.sendMessageTopUpNotification = (appCtx, messageBody) => {
  return sqs.sendMessage(
    appCtx,
    "SEND_TOPUP_NOTIFICATION",
    variables.serviceName,
    JSON.stringify(messageBody)
  );
};

exports.sendMessageBankTransferRequest = (appCtx, messageBody) => {
  return fsTxWorkerSQS.sendMessage(
    appCtx,
    "CREATE_BANK_TRANSFER_TX",
    variables.serviceName,
    JSON.stringify(messageBody)
  );
};

exports.sendPartnerInvoicePaymentNotification = (appCtx, messageBody) => {
  return sqs.sendMessage(
    appCtx,
    "SEND_PARTNER_INVOICE_PAYMENT_NOTIFICATION",
    variables.serviceName,
    JSON.stringify(messageBody)
  );
};

exports.expirePartnerInvoice = (appCtx, messageBody) => {
  return sqs.sendMessage(
    appCtx,
    "EXPIRE_PARTNER_INVOICE",
    variables.serviceName,
    JSON.stringify(messageBody)
  );
};
