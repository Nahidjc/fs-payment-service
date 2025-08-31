const { toBoolean } = require("au-helpers").stringHelpers;
const env = process.env.APP_ENV || "dev";
const host = process.env.HOST || "localhost";
const appPort = process.env.APP_PORT;
const loggerName = process.env.LOGGER_NAME;
const logLevel = process.env.LOG_LEVEL;
const serviceDomain = process.env.SERVICE_DOMAIN;
const serviceName = process.env.SERVICE_NAME;
const crmAdapterUrl = process.env.CRM_ADAPTER_URL;
const wirecardAdapterUrl = process.env.WIRECARD_ADAPTER_URL;
const wirecardCallbackUrl =
  process.env.FS_PAYMENT_SERVICE_WIRECARD_CALLBACK_URL;
const wirecardIPNUrl = process.env.FS_PAYMENT_SERVICE_WIRECARD_IPN_URL;
const lsMembershipServiceUrl = process.env.LS_MEMBERSHIP_SERVICE_URL;
const cxUserServiceUrl = process.env.CX_USER_SERVICE_URL;
const fsCardServiceUrl = process.env.FS_CARD_SERVICE_URL;
const wirecardThemeName = process.env.WIRECARD_THEME_NAME;
const awsRegion = process.env.AWS_REGION;
const paymentServiceWorkerSQSUrl = process.env.PAYMENT_SERVICE_WORKER_SQS;
const fsTxServiceWorkerSQSUrl = process.env.FS_TX_SERVICE_WORKER_SQS;

const wirecardCrmTransactionStatus = {
  PENDING: "PENDING",
  COMPLETE: "COMPLETE",
  FAILED: "FAILED",
  CANCELLED: "CANCELLED",
  EXCEPTION: "EXCEPTION"
};
const txServiceUrl = process.env.FS_TX_SERVICE;
const wirecardCrmTransactionType = {
  GOODS: "GOODS",
  SUBSCRIPTION: "MEMBERSHIP",
  WALLET_LOAD: "WALLET_LOAD",
  CRYPTO: "CRYPTO",
  SUBSCRIPTION_RECURRING: "SUBSCRIPTION_RECURRING"
};
const wcCardTable = process.env.WIRECARD_CARD_SAVE_REQUEST_TABLE;
const ttl = process.env.TTL;

const seamlessPaymentMethods = ["creditcard"];
const subscriptionPaymentMethods = { creditcard: "CARD", discountcode: "DISCOUNTCODE", corporatewallet: "CORPORATEWALLET" };

const paymentMethods = {
  CREDITCARD: "CREDITCARD",
  ALIPAY: "ALIPAY",
  CORPORATE_WALLET: "CORPORATE_WALLET",
  DISCOUNTCODE: "DISCOUNTCODE",
};

const paymentProcessorChannels = {
  CARD: "CARD"
};

const remittanceStatus = {
  Requested: "Requested",
  Sent: "Sent",
  Received: "Received",
  Paid: "Paid",
  Cancelled: "Cancelled",
  Expired: "Expired",
  ProcessingException: "ProcessingException"
};
const checkoutWebAppUrl = process.env.CHECKOUT_WEB_APP_URL;
const wcCheckoutWebAppUrl = process.env.WC_CHECKOUT_WEB_APP_URL;
const tvCheckoutWebAppUrl = process.env.TV_CHECKOUT_WEB_APP_URL;
const akashxCheckoutWebAppUrl = process.env.AKASHX_CHECKOUT_WEB_APP_URL;
const freebayCheckoutWebAppUrl = process.env.FB_CHECKOUT_WEB_APP_URL;
const dreamWalletCheckoutWebAppUrl = process.env.WV_CHECKOUT_WEB_APP_URL;
const midasCheckoutWebAppUrl = process.env.MD_CHECKOUT_WEB_APP_URL;
const suisseCapitalCheckoutWebAppUrl = process.env.SC_CHECKOUT_WEB_APP_URL;
const gslCheckoutWebAppUrl = process.env.GSL_CHECKOUT_WEB_APP_URL;
const owlCheckoutWebAppUrl = process.env.OWL_CHECKOUT_WEB_APP_URL;
const pagosCheckoutWebAppUrl = process.env.PAGOS_CHECKOUT_WEB_APP_URL;

const codesTable = process.env.PAYMENT_CODES_TABLE;
const paymentsTable = process.env.PAYMENTS_TABLE;
const remittanceCodeTtl = process.env.REMITTANCE_CODE_TTL; // seconds
const checkoutAdapterUrl = process.env.CHECKOUT_ADAPTER_URL;
const apexxAdapterUrl = process.env.APEXX_ADAPTER_URL;
const membershipPlanTable = process.env.MEMBERSHIP_PLAN_TABLE;
const userSubscriptionTable = process.env.USER_SUBSCRIPTIONS_TABLE;
const partnersTable = process.env.PARTNERS_TABLE;
const shippingConfigurationTable = process.env.SHIPPING_TABLE;
const isCheckoutLive = toBoolean(process.env.IS_CHECKOUT_PROCESSOR_LIVE);

const checkoutResponse = {
  Authorized: "Authorized",
  Pending: "Pending",
  Verified: "Card Verified",
  Captured: "Captured",
  Declined: "Declined",
  Paid: "Paid"
};
const checkoutWebhook = {
  Success: "payment_paid",
  Failed: "payment_declined"
};
const checkoutWebHookEvents = {
  PAID: "payment_paid",
  DECLINED: "payment_declined",
  APPROVED: "payment_approved",
  DECLINED_CAPTURE: "payment_capture_declined",
  CAPTURED: "payment_captured",
  VOID: "payment_voided"
};
const txCodes = {
  withdraw: "WIR",
  remittance: "FPP",
  topUp: "TLF"
};
const txForceRefreshEnabled = true;
const accountServiceUrl = process.env.ACCOUNT_SERVICE_URL;
const feeServiceUrl = process.env.FEE_SERVICE_URL;
const bitlyAdapterUrl = process.env.BITLY_ADAPTER_URL;
const loqateAdapterUrl = process.env.LOQATE_ADAPTER_URL;
const adjustmentCode = {
  remittanceFee: "FPP",
  remittance: "DPP"
};
const smsType = "Transactional";
const MAIDServiceType = {
  SAVEDCARD: "SUBSCRIPTION",
  SUBSCRIPTION_RECURRING: "SUBSCRIPTION",
  WALLET_LOAD: "Wallet Load"
};
const bankTransferRequestType = {
  Topup: "Topup",
  Payment: "Payment"
};

const bankTransferRequestStatus = {
  Processed: "Processed"
};
const walletLoadDescription = "Wallet Load from Card";
const walletLoadCode = "TOPUP - ";
const recurringSequence = {
  FIRST: "first",
  RECURRING: "recurring",
  FINAL: "final"
};
const eWalletRecurringReference = "Manual Recurring Payment";
const isSandbox = process.env.IS_SANDBOX;
const jwtSecret = process.env.JWT_SECRET;
const remittanceCodeStatus = {
  Active: "Active",
  Used: "Used"
};
const accountStatus = {
  Active: 1,
  Deactivate: 2
};
const accountTypes = {
  MasterCard: 1,
  eWallet: 2
};
const processorTransactionStatus = {
  FAILED: "Failed",
  COMPLETE: "Complete",
  CANCELLED: "Cancelled",
  EXCEPTION: "Exception",
  PENDING: "Pending",
  HOLD: "Hold",
  CAPTURED: "Captured"
};
const paymentTypes = {
  REMITTANCE: "Push",
  SUBSCRIPTION: "SUBSCRIPTION",
  SUBSCRIPTION_UPGRADE: "SUBSCRIPTION_UPGRADE",
  CREATE_CARD: "CREATE_CARD",
  SUBSCRIPTION_RECURRING: "SUBSCRIPTION_RECURRING",
  CREATE_VIRTUAL_CARD: "CREATE_VIRTUAL_CARD",
  PARTNER_INVOICE: "PARTNER_INVOICE"
};
const discountCodePaymentTypes = [
  paymentTypes.SUBSCRIPTION,
  paymentTypes.SUBSCRIPTION_UPGRADE,
  paymentTypes.SUBSCRIPTION_RECURRING
];
const discountCodeTypes = {
  cardPurchase: "Gift Card - Card Purchase"
};
const cardPurchaseActionTypes = {
  CARD_CREATE: "CARD_CREATE",
  CARD_UPGRADE: "CARD_UPGRADE",
  CARD_PURCHASE: "CARD_PURCHASE"
};
const cardPurchasePaymentReference = {
  CARD_CREATE: "MasterCard Create",
  CARD_UPGRADE: "MasterCard Upgrade"
};
const cryptoBeneficiaryTypes = {
  CARD_PURCHASE: "Card Purchase",
  CARD_UPGRADE: "Card Upgrade"
};
const subscriptionEvents = {
  SUBSCRIPTION_RECURRING: "RE_SUBS",
  SUBSCRIPTION_UPGRADE: "UPGRADE",
  CREATE_CARD: "CREATE_CARD",
  UPGRADE_CARD: "UPGRADE_CARD"
};
const cardTokensTable = process.env.CARD_TOKENS_TABLE;
const cardTokensTableIndex = {
  contactIdGSI: "contactId-index"
};
const remittancePublicPortals = {
  "3069a4cb-22df-4316-aeea-0e4f6d5daa8a":checkoutWebAppUrl,
  [process.env.PARTNER_ID_SUISSE_CAPITAL]:suisseCapitalCheckoutWebAppUrl,
  [process.env.PARTNER_ID_WORLD_CLUB]:wcCheckoutWebAppUrl,
  [process.env.PARTNER_ID_TRIVI]:tvCheckoutWebAppUrl,
  [process.env.PARTNER_ID_AKASHX]:akashxCheckoutWebAppUrl,
  [process.env.PARTNER_ID_AKASHX_US]:akashxCheckoutWebAppUrl,
  [process.env.PARTNER_ID_CLUBSWAN_US]:checkoutWebAppUrl,
  [process.env.PARTNER_ID_DREAM_WALLET]:dreamWalletCheckoutWebAppUrl,
  [process.env.PARTNER_ID_FREEBAY]:freebayCheckoutWebAppUrl,
  [process.env.PARTNER_ID_MIDAS_CLUB]:midasCheckoutWebAppUrl,
  [process.env.PARTNER_ID_GSL]:gslCheckoutWebAppUrl,
  [process.env.PARTNER_ID_OWL]:owlCheckoutWebAppUrl,
  [process.env.PARTNER_ID_GSL_US]:gslCheckoutWebAppUrl,
  [process.env.PARTNER_ID_PAGOS]:pagosCheckoutWebAppUrl,
  [process.env.PARTNER_ID_PAGOS_US]:pagosCheckoutWebAppUrl
 };
const paymentProcessor = {
  CHECKOUT: "CHECKOUT",
  WIRECARD: "WIRECARD",
  APEXX: "APEXX",
  STRIPE: "STRIPE"
};
const paymentProcessorTransactionTypes = {
  SUBSCRIPTION: "SUBSCRIPTION",
  SUBSCRIPTION_UPGRADE: "SUBSCRIPTION_UPGRADE",
  CREATE_CARD: "CREATE_CARD",
  UPGRADE_CARD: "UPGRADE_CARD",
  RE_SUBSCRIPTION: "RE_SUBSCRIPTION",
  LOAD: "LOAD",
  ADD_CARD : "ADD_CARD",
  CREATE_VIRTUAL_CARD: "CREATE_VIRTUAL_CARD",
  PARTNER_INVOICE: "PARTNER_INVOICE"
};
const countryTable = process.env.COUNTRY_TABLE;

const countryTableIndexes = {
  idPaymentsLSI: "id-payments-index",
  idResidenceLSI: "id-residence-index",
  idEuLSI: "id-eu-index",
  iso2GSI: "iso2-index"
};

const shippingConfigTableIndexes = {
  partnerIdPlanCodeIndex: "partnerId-planCode-index"
};

const topUpFeeDisabledCountriesISO2 = ["GB"];

const partners = {
  BCN: "f80c2f2d-c7f8-4f18-950e-0100df2a05eb",
  ClubSwan: "3069a4cb-22df-4316-aeea-0e4f6d5daa8a",
  AuraeLifestyle: "e2f3f79d-793d-e811-a8a8-00224801a0fe",
  AuraeLifestyleUS: process.env.PARTNER_ID_AU_LIFESTYLE_US,
  AuraeLux: "9c23b86c-890f-e911-a8bd-00224801a03a",
  CBG: "6b5433bc-93db-e811-a8ba-00224801a03a",
  Employee: "d45e44db-7d69-e811-a95a-002248015a9d",
  Onyx: "2625a1b5-5b6a-e911-a8ce-0022480173bb",
  SuisseCapital: process.env.PARTNER_ID_SUISSE_CAPITAL,
  WorldClub: process.env.PARTNER_ID_WORLD_CLUB,
  Trivi: process.env.PARTNER_ID_TRIVI,
  AkashX: process.env.PARTNER_ID_AKASHX,
  AkashXUS: process.env.PARTNER_ID_AKASHX_US,
  ClubSwanUS: process.env.PARTNER_ID_CLUBSWAN_US,
  DreamWallet: process.env.PARTNER_ID_DREAM_WALLET,
  Freebay: process.env.PARTNER_ID_FREEBAY,
  MidasClub: process.env.PARTNER_ID_MIDAS_CLUB,
  GSL: process.env.PARTNER_ID_GSL,
  OWL: process.env.PARTNER_ID_OWL,
  GSLUS: process.env.PARTNER_ID_GSL_US,
  PAGOS: process.env.PARTNER_ID_PAGOS,
  PAGOSUS: process.env.PARTNER_ID_PAGOS_US,
  PlatinCoin: process.env.PARTNER_ID_PLATIN_COIN,
  EarnGuild: process.env.PARTNER_ID_EARN_GUILD,
  LedgerScore: process.env.PARTNER_ID_LEDGER_SCORE,
  HODL: process.env.PARTNER_ID_HODL,
  HODLUS: process.env.PARTNER_ID_HODL_US,
  EndPoint: process.env.PARTNER_ID_ENDPOINT,
  EndPointUS: process.env.PARTNER_ID_ENDPOINT_US,
  ArduPay: process.env.PARTNER_ID_ARDUPAY,
  ArduPayUS: process.env.PARTNER_ID_ARDUPAY_US,
  ClubPhoenix: process.env.PARTNER_ID_CLUBPHOENIX,
  ClubPhoenixUS: process.env.PARTNER_ID_CLUBPHOENIX_US,
  AubitPay: process.env.PARTNER_ID_AUBITPAY,
  AubitPayUS: process.env.PARTNER_ID_AUBITPAY_US,
  TestWhitelabel: process.env.PARTNER_ID_TEST_WHITELABEL,
  Coinovy: process.env.PARTNER_ID_COINOVY,
  CoinovyUS: process.env.PARTNER_ID_COINOVY_US,
  Noe: process.env.PARTNER_ID_NOE,
  NoeUS: process.env.PARTNER_ID_NOE_US,
  Milio: process.env.PARTNER_ID_MILIO,
  CashFT: process.env.PARTNER_ID_CASHFT,
  AMWallet: process.env.PARTNER_ID_AMWALLET,
  InfinityClubCards: process.env.PARTNER_ID_INFINITY_CLUB_CARDS,
  InfinityClubCardsUS: process.env.PARTNER_ID_INFINITY_CLUB_CARDS_US,
  LyopayPro: process.env.PARTNER_ID_LYOPAYPRO,
  Neurotrade: process.env.PARTNER_ID_NEUROTRADE,
  DEBT: process.env.PARTNER_ID_DEBT,
  NovemGoldCard: process.env.PARTNER_ID_NOVEM_GOLD_CARD,
  Seacret: process.env.PARTNER_ID_SEACRET,
  SeacretUS: process.env.PARTNER_ID_SEACRET_US,
  GlobalCard: process.env.PARTNER_ID_GLOBAL_CARD,
  NexusPrime: process.env.PARTNER_ID_NEXUS_PRIME,
  BCFClub: process.env.PARTNER_ID_BLOCKCHAIN_FUNDING_CLUB,
  BCFClubUS: process.env.PARTNER_ID_BLOCKCHAIN_FUNDING_CLUB_US,
  WBPays: process.env.PARTNER_ID_WB_PAYS,
  Shido: process.env.PARTNER_ID_SHIDO,
  ShidoUS: process.env.PARTNER_ID_SHIDO_US,
  Ultima: process.env.PARTNER_ID_ULTIMA,
  UIGISocialClub: process.env.PARTNER_ID_UIGI_SOCIAL_CLUB,
  UIGISocialClubUS: process.env.PARTNER_ID_UIGI_SOCIAL_CLUB_US,
  Aurix: process.env.PARTNER_ID_AURIX,
  LifestyleSeven: process.env.PARTNER_ID_LIFESTYLE_SEVEN,
  ApexCardServices: process.env.PARTNER_ID_APEX_CARD_SERVICES,
  ApexCardServicesUS: process.env.PARTNER_ID_APEX_CARD_SERVICES_US,
  XRPayNet: process.env.PARTNER_ID_XRPAYNET,
  BravaVIP: process.env.PARTNER_ID_BRAVA_VIP,
  WallMoneyLifestyle: process.env.PARTNER_ID_WALL_MONEY_LIFESTYLE
};

const confirmationThreshold = 30; // minute

const checkoutAdditionalInfoEnabledCountries = ["GB"];
const checkoutAdditionalInfoEnabledCardSchemes = ["VISA"];
const GBRecipientPostCodeSeparators = [" ", "/", "-"];
const GBRecipientPostCodeLimit = 3;
const GBRecipientSurnameLimit = 6;
const fxServiceUrl = process.env.FX_SERVICE_URL;

const apexxWebhookUrl = process.env.APEXX_WEBHOOK_URL;
const apexxStatus = {
  PENDING: "PENDING",
  AUTHORISED: "AUTHORISED",
  CAPTURED: "CAPTURED",
  SETTLED: "SETTLED",
  THREE_DS: "3DS_REQUIRED",
  FAILED: "FAILED",
  DECLINED: "DECLINED",
  CANCELLED: "CANCELLED"
};
const failedTransactionStatus = [
  apexxStatus.CANCELLED,
  apexxStatus.DECLINED,
  apexxStatus.FAILED
];
const apexxUrls = {
  membershipReturn: `${apexxWebhookUrl}/payment-processor/return/payment/membership`,
  membershipUpgradeReturn: `${apexxWebhookUrl}/payment-processor/return/payment/membership/upgrade`,
  membershipReturnResub: `${apexxWebhookUrl}/payment-processor/return/payment/membership/re-sub`,
  membershipCallback: `${apexxWebhookUrl}/payment-processor/webhook/membership`,
  membershipUpgradeCallback: `${apexxWebhookUrl}/payment-processor/webhook/membership/upgrade`,
  membershipCallbackResub: `${apexxWebhookUrl}/payment-processor/webhook/membership/re-sub`,
  membershipRecurring: `${apexxWebhookUrl}/payment-processor/webhook/membership/recurring`,
  topupReturn: `${apexxWebhookUrl}/payment-processor/return/payment/top-up`,
  topupCallback: `${apexxWebhookUrl}/payment-processor/webhook/top-up`,
  autoTopupCallback: `${apexxWebhookUrl}/payment-processor/webhook/top-up/recurring`,
  authorizationReturn: `${apexxWebhookUrl}/payment-processor/return/token`,
  addCardCallback: `${apexxWebhookUrl}/payment-processor/webhook/token`,
  virtualCardActivationReturn: `${apexxWebhookUrl}/payment-processor/return/payment/top-up/virtual-card/activate`,
  virtualCardActivationCallback: `${apexxWebhookUrl}/payment-processor/webhook/top-up/virtual-card/activate`,
  virtualCardCreateReturn: `${apexxWebhookUrl}/payment-processor/return/payment/virtual-card/create`,
  virtualCardCreateCallback: `${apexxWebhookUrl}/payment-processor/webhook/virtual-card/create`,
  cardPurchaseReturn: `${apexxWebhookUrl}/payment-processor/return/payment/card-purchase`,
  cardPurchaseCallback: `${apexxWebhookUrl}/payment-processor/webhook/card-purchase`,
  partnerInvoiceReturn: `${apexxWebhookUrl}/payment-processor/return/payment/partner-invoice`,
  partnerInvoiceCallback: `${apexxWebhookUrl}/payment-processor/webhook/payment/partner-invoice`
};
const apexxRecurringTypes = {
  FIRST: "first",
  RECURRING: "recurring"
};
const apexxCardVerificationAmount = 1;
const stateRequiredCountries = ["US", "CA"];
const defaultCanadianState = "Ontario";

const membershipUpgradeAllowedPartners = [
  process.env.PARTNER_ID_PLATIN_COIN,
  process.env.PARTNER_ID_GLOBAL_CARD,
  process.env.PARTNER_ID_ULTIMA
];
const idValidationRegex = "/^[A-Z0-9]{8}-([A-Z0-9]{4}-){3}[A-Z0-9]{12}$/i";

const drafterTypes = {
  FIAT_VIRTUAL_CARD_ACTIVATE_PAYMENT_INIT: "FIAT_VIRTUAL_CARD_ACTIVATE_PAYMENT_INIT",
  FIAT_VIRTUAL_CARD_CREATE_PAYMENT_INIT: "FIAT_VIRTUAL_CARD_CREATE_PAYMENT_INIT",
  FIAT_CARD_PURCHASE_PAYMENT_CARD_INIT: "FIAT_CARD_PURCHASE_PAYMENT_CARD_INIT",
  FIAT_CARD_PURCHASE_PAYMENT_CRYPTO_INIT: "FIAT_CARD_PURCHASE_PAYMENT_CRYPTO_INIT"
};
const tokenRoutes = {
  SIGN: "sign"
};
const tokenTypes = {
  confirm: "confirm"
};
const drafterArn = process.env.TOTP_DRAFTER_ARN;
const verifierArn = process.env.TOTP_VERIFIER_ARN;

const binLength = 6;
const cardLastDigitsLength = 4;
const stringifySpace = 2;

const cxPvtApiGw = process.env.CX_API_GW;
const defaultVirtualCardPaymentCurrency = "USD";

const stripeCallbackTypes = {
  CHARGE_SUCCEEDED: "charge.succeeded",
  CHARGE_FAILED: "charge.failed",
  PAYMENT_INTENT_SUCCEEDED: "payment_intent.succeeded",
  PAYMENT_INTENT_FAILED: "payment_intent.payment_failed"
};

const regulatedEntity = {
  NVAYO: "NVAYO",
  COINX: "COINX"
};

const stripeAdapterUrl = checkoutAdapterUrl;
const stripeAllowedCardBrandForTopup = ["VISA", "MASTERCARD"];
const stripeAllowedCardBrand = ["VISA", "MASTERCARD"];
const toFixedDecimalDigit = 2;
const cardNumberLength = 16;

//TODO: move this to config DDB
const topUpCurrencies = {
  APEXX: {
    enabled: ["USD", "GBP", "EUR"],
    disabled: ["JPY", "CNY", "PHP"]
  },
  STRIPE: {
    enabled: ["USD", "GBP", "EUR", "CNY", "JPY"],
    disabled: ["PHP"]
  }
};

const stripeJPYMinTopUpAmount = 100;
const stripeWebhookSigningSecret = process.env.STRIPE_WEBHOOK_SIGNING_SECRET;

const unparsedBody = Symbol.for("unparsedBody");

const stripeStatuses = {
  SUCCEEDED: "succeeded",
  CAPTURED: "captured"
};
const cryptoDebitStatuses = {
  DEBITED: "DEBITED"
};
const cardPurchasePaymentMethods = {
  CRYPTO: "crypto"
};
const lsPrivateApiGW = process.env.LS_API_GW;
const bcPrivateApiGW = process.env.BC_API_GW;

const partnerPaymentConfigurations = {
  [process.env.PARTNER_ID_HODL]: {
    partnerNameCode: "HODL",
    partnerInvoicePortal: process.env.HODL_PORTAL_URL
  },
  [process.env.PARTNER_ID_HODL_US]: {
    partnerNameCode: "HODL",
    partnerInvoicePortal: process.env.HODL_PORTAL_URL
  },
  [process.env.PARTNER_ID_NEXUS_PRIME]: {
    partnerNameCode: "NXP",
    partnerInvoicePortal: process.env.NEXUS_PRIME_PORTAL_URL
  },
  [process.env.PARTNER_ID_ULTIMA]: {
    partnerNameCode: "ULT",
    partnerInvoicePortal: process.env.ULTIMA_PORTAL_URL
  }
};

const currencyTable = process.env.CURRENCY_TABLE;

const invoiceCurrencies = ["USD", "EUR", "GBP"];

const invoiceStatus = {
  PENDING: "PENDING",
  PROCESSING: "PROCESSING",
  COMPLETED: "COMPLETED",
  EXPIRED: "EXPIRED",
  CANCELED: "CANCELED",
  PAYMENT_FAILED: "PAYMENT_FAILED",
  DEBITED: "DEBITED"
};

const invoicePaymentCurrencies = ["USD", "EUR", "GBP"];

const invoicePaymentMethods = {
  EXTERNAL_CARD: "EXTERNAL_CARD",
  EXTERNAL_CRYPTO: "EXTERNAL_CRYPTO"
};

const invoicePaymentTransactionStatus = {
  PENDING: "PENDING",
  COMPLETE: "COMPLETE",
  FAILED: "FAILED",
  EXCEPTION: "EXCEPTION",
  CANCELLED: "CANCELLED"
};

const invoicePaymentStripeAllowedCountryCode = "US";

const topupDisabledCountries = ["US"];
const invoicePaymentStripeAllowedNvayoPartners = [
  partners.NexusPrime
];

const variables = {
  env,
  host,
  appPort,
  loggerName,
  logLevel,
  serviceDomain,
  serviceName,
  crmAdapterUrl,
  wirecardAdapterUrl,
  wirecardCallbackUrl,
  wirecardIPNUrl,
  lsMembershipServiceUrl,
  cxUserServiceUrl,
  wirecardCrmTransactionStatus,
  wirecardCrmTransactionType,
  wirecardThemeName,
  awsRegion,
  wcCardTable,
  ttl,
  seamlessPaymentMethods,
  paymentMethods,
  paymentProcessorChannels,
  remittanceStatus,
  checkoutWebAppUrl,
  bitlyAdapterUrl,
  codesTable,
  remittanceCodeTtl,
  checkoutAdapterUrl,
  apexxAdapterUrl,
  checkoutResponse,
  checkoutWebhook,
  checkoutWebHookEvents,
  apexxStatus,
  txCodes,
  txForceRefreshEnabled,
  accountServiceUrl,
  feeServiceUrl,
  adjustmentCode,
  smsType,
  MAIDServiceType,
  txServiceUrl,
  bankTransferRequestType,
  bankTransferRequestStatus,
  walletLoadDescription,
  walletLoadCode,
  subscriptionPaymentMethods,
  recurringSequence,
  eWalletRecurringReference,
  isSandbox,
  loqateAdapterUrl,
  paymentsTable,
  jwtSecret,
  remittanceCodeStatus,
  paymentServiceWorkerSQSUrl,
  processorTransactionStatus,
  paymentTypes,
  cardTokensTable,
  cardTokensTableIndex,
  remittancePublicPortals,
  wcCheckoutWebAppUrl,
  tvCheckoutWebAppUrl,
  paymentProcessor,
  paymentProcessorTransactionTypes,
  membershipPlanTable,
  userSubscriptionTable,
  partnersTable,
  akashxCheckoutWebAppUrl,
  topUpFeeDisabledCountriesISO2,
  partners,
  countryTable,
  countryTableIndexes,
  dreamWalletCheckoutWebAppUrl,
  subscriptionEvents,
  confirmationThreshold,
  freebayCheckoutWebAppUrl,
  checkoutAdditionalInfoEnabledCountries,
  checkoutAdditionalInfoEnabledCardSchemes,
  midasCheckoutWebAppUrl,
  GBRecipientPostCodeSeparators,
  GBRecipientPostCodeLimit,
  GBRecipientSurnameLimit,
  suisseCapitalCheckoutWebAppUrl,
  gslCheckoutWebAppUrl,
  fxServiceUrl,
  owlCheckoutWebAppUrl,
  pagosCheckoutWebAppUrl,
  apexxWebhookUrl,
  apexxUrls,
  apexxRecurringTypes,
  apexxCardVerificationAmount,
  isCheckoutLive,
  defaultCanadianState,
  stateRequiredCountries,
  membershipUpgradeAllowedPartners,
  idValidationRegex,
  failedTransactionStatus,
  drafterTypes,
  tokenRoutes,
  tokenTypes,
  drafterArn,
  verifierArn,
  accountStatus,
  fsCardServiceUrl,
  binLength,
  cardLastDigitsLength,
  stringifySpace,
  cxPvtApiGw,
  defaultVirtualCardPaymentCurrency,
  stripeCallbackTypes,
  regulatedEntity,
  stripeAdapterUrl,
  stripeAllowedCardBrandForTopup,
  stripeAllowedCardBrand,
  toFixedDecimalDigit,
  cardNumberLength,
  topUpCurrencies,
  stripeJPYMinTopUpAmount,
  discountCodePaymentTypes,
  stripeStatuses,
  unparsedBody,
  stripeWebhookSigningSecret,
  discountCodeTypes,
  cardPurchaseActionTypes,
  cardPurchasePaymentReference,
  lsPrivateApiGW,
  cryptoDebitStatuses,
  bcPrivateApiGW,
  cardPurchasePaymentMethods,
  shippingConfigurationTable,
  shippingConfigTableIndexes,
  cryptoBeneficiaryTypes,
  fsTxServiceWorkerSQSUrl,
  accountTypes,
  currencyTable,
  partnerPaymentConfigurations,
  invoiceCurrencies,
  invoiceStatus,
  invoicePaymentMethods,
  invoicePaymentTransactionStatus,
  invoicePaymentStripeAllowedCountryCode,
  topupDisabledCountries,
  invoicePaymentCurrencies,
  invoicePaymentStripeAllowedNvayoPartners
};

module.exports = variables;