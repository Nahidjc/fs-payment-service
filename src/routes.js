const Router = require("koa-router");

const healthController = require("./controllers/health");
const callbacksController = require("./controllers/callbacks");
const addCardCallbacksController = require("./controllers/addCardCallbacks");
const manualRecurringCallbacksController = require("./controllers/manualRecurringCallbacks");
const manualRecurringPaymentsController = require("./controllers/manualRecurringPayments");
const paymentsController = require("./controllers/payments");
const topUpController = require("./controllers/topUp");
const wcCardsController = require("./controllers/wcCards");
const remittanceController = require("./controllers/remittance");
const recurringController = require("./controllers/recurring");
const paymentCardsController = require("./controllers/paymentCards");
const virtualCardsController = require("./controllers/virtualCards");
const virtualCardsCallbacksController = require("./controllers/virtualCardCallbacks");
const membershipUpgradeCallbacksController = require("./controllers/membershipUpgradeCallbacks");
const topupCallbacksController  = require("./controllers/topupCallbacks");
const stripeWebhooksController = require("./controllers/stripeWebhooks");
const cardPurchasesController = require("./controllers/cardPurchases");
const cardPurchaseCallbacksController = require("./controllers/cardPurchaseCallbacks");
const { verifyStripeWebhookSignature } = require("./middlewares/verifySignature");
const partnerInvoicesController = require("./controllers/partnerInvoices");
const partnerInvoiceCallbacksController = require("./controllers/partnerInvoiceCallbacks");

const router = new Router();

router
  .get("/health", healthController.health)
  // forbidden route start
  .post("/payments/top-up", topUpController.initiate)
  .post("/payments/cards", wcCardsController.addToCache)
  .get("/payments/cards/:id", wcCardsController.details)
  .get("/payments/cards", wcCardsController.list)
  .put("/payments/cards/:id", wcCardsController.update)
  .delete("/payments/cards/:id", wcCardsController.delete)
  .post("/wirecard/callback", callbacksController.wirecardCallback)
  .post("/wirecard/ipn", callbacksController.wirecardIPN)
  .post("/checkout/callback", callbacksController.checkoutPayment)
  .post("/remittance-draft", remittanceController.createDraft)
  .post("/remittance", remittanceController.createRequest)
  .post("/remittance/verify-code", remittanceController.verify)
  .post("/remittance/payout", remittanceController.process)
  .post("/remittance/callback", remittanceController.webhook)
  .get("/remittance-fee", remittanceController.getFee)
  .get("/remittance/:id", remittanceController.getDetails)
  .post("/remittance/resend-code", remittanceController.resendCode)
  .get("/remittance", remittanceController.list)
  .put("/remittance/:id/cancel", remittanceController.cancel)
  .put("/remittance/:id/receive", remittanceController.receive)
  .put("/remittance/:id/status", remittanceController.updateStatus)
  // forbidden route end

  .post("/payments", paymentsController.createPayment)
  .post("/payments/draft", paymentsController.createPaymentDraft)
  .get("/payment/:paymentId", paymentsController.getPaymentDetails)
  .post("/payments/recurring", recurringController.createRecurring)
  .post("/payments/confirm", paymentsController.paymentConfirm)
  .post("/payment/top-up/draft", topUpController.draft)

  // private endpoint
  .get("/private/payments/cards/:id", paymentCardsController.privateDetails)
  .post("/private/payment/account/card-purchase/calculation", cardPurchasesController.privatePaymentDraft)

  // v2 endpoints
  .post("/v2/payments/draft", paymentsController.createPaymentDraftV2)
  .get("/v2/payments/cards", paymentCardsController.list)
  .post("/v2/payments/cards", paymentCardsController.addCard)
  .post("/v2/payments/top-up", topUpController.payment)
  .get("/v2/payment/top-up/enabled-currency", topUpController.getTopupEnabledCurrency)
  .get("/v2/payment/shipping", paymentsController.shippingList)
  .get("/private/payment/shipping", paymentsController.shippingList)
  .post("/v2/payments/membership", paymentsController.createPaymentV2) // TODO:pay membership joining by card only
  .post("/v2/payments/membership/re-sub/card", manualRecurringPaymentsController.paymentByCard)
  .get("/v2/payments/:paymentId/three-ds", paymentCardsController.get3dsData)
  .get("/v2/payments/top-up/three-ds/token", paymentCardsController.generateThreeDsToken)
  .post("/v2/payments/top-up/three-ds/verify", paymentCardsController.verify3dsData)
  .post("/v2/payments/membership/upgrade/card", paymentCardsController.membershipUpgradePayment)
  .post("/v2/payments/membership/upgrade/card/draft", paymentCardsController.membershipUpgradePaymentDraft)
  .post("/v2/payments/virtual-card/activate/card/initiate", virtualCardsController.activateInitiate)
  .post("/v2/payments/virtual-card/activate/card", virtualCardsController.activateConfirm)
  .post("/v2/payments/virtual-card/create/card/initiate", virtualCardsController.createInitiate)
  .post("/v2/payments/virtual-card/create/card", virtualCardsController.createConfirm)
  .get("/v2/payment/payment-processor", paymentsController.getPaymentProcessorByPartner)
  .post("/v2/payment/card/account/card-purchase/initiate", cardPurchasesController.initiate)
  .post("/v2/payment/card/account/card-purchase", cardPurchasesController.confirm)
  .post("/v2/payment/crypto/account/card-purchase/initiate", cardPurchasesController.initiateByCrypto)
  .post("/v2/payment/crypto/account/card-purchase", cardPurchasesController.confirmByCrypto)
  .post("/v2/payment/account/card-purchase/draft", cardPurchasesController.paymentDraft)
  .post("/v2/partner/payment/invoice", partnerInvoicesController.create)
  .get("/v2/payment/partner-invoice/:invoiceId", partnerInvoicesController.getPublicInvoice)
  .get("/v2/partner/payment/invoice/:id", partnerInvoicesController.getPartnerInvoice)
  .post("/v2/payment/card/partner-invoice", partnerInvoicesController.partnerInvoiceCardPayment)
  .post("/v2/payment/card/partner-invoice/draft", partnerInvoicesController.partnerInvoicePaymentDraft)

  // apexx webhooks
  .post("/payment-processor/return/payment/membership", callbacksController.processPaymentReturn)
  .post("/payment-processor/return/payment/membership/upgrade", membershipUpgradeCallbacksController.processReturn)
  .post("/payment-processor/return/payment/membership/re-sub", manualRecurringCallbacksController.processPaymentReturn)
  .post("/payment-processor/webhook/membership/re-sub", manualRecurringCallbacksController.processRecurringCallback)
  .post("/payment-processor/webhook/membership", callbacksController.processPaymentCallback)
  .post("/payment-processor/webhook/membership/upgrade", membershipUpgradeCallbacksController.processCallback)
  .post("/payment-processor/webhook/membership/recurring", callbacksController.processRecurringCallback)
  .post("/payment-processor/return/payment/top-up", callbacksController.processTopupReturn)
  .post("/payment-processor/webhook/top-up", callbacksController.processTopupCallback)
  .post("/payment-processor/return/payment/top-up/virtual-card/activate", virtualCardsCallbacksController.processActivateReturn)
  .post("/payment-processor/webhook/top-up/virtual-card/activate", virtualCardsCallbacksController.processActivateCallback)
  .post("/payment-processor/webhook/token", addCardCallbacksController.processCallback)
  .post("/payment-processor/return/token", addCardCallbacksController.processReturn)
  .post("/payment-processor/return/payment/virtual-card/create", virtualCardsCallbacksController.processCreateReturn)
  .post("/payment-processor/webhook/virtual-card/create", virtualCardsCallbacksController.processCreateCallback)
  .post("/payment-processor/return/payment/card-purchase", cardPurchaseCallbacksController.processReturn)
  .post("/payment-processor/webhook/card-purchase", cardPurchaseCallbacksController.processCallback)
  .post("/payment-processor/return/payment/partner-invoice", partnerInvoiceCallbacksController.processReturn)
  .post("/payment-processor/webhook/payment/partner-invoice", partnerInvoiceCallbacksController.processCallback)
  .post("/internal/partner-invoice/notification/send", partnerInvoicesController.internalSendNotification)

  // stripe webhook
  .post("/payment-processor/stripe/webhook/payment", verifyStripeWebhookSignature, stripeWebhooksController.process)
  .post("/payment-processor/stripe/webhook/payment/top-up", verifyStripeWebhookSignature, topupCallbacksController.processStripeTopup);

module.exports = router;
