exports.paymentDDBResponse = {
  amount: 50,
  contactId: "80f9bc14-3cf1-4516-859c-248278460787",
  feePercent: 0.15,
  paymentProcessorId: "f3653bd8-8332-ec11-b6e6-002248418149",
  fee: 7.5,
  paymentProcessor: "Stripe",
  transactionType: "LOAD",
  reference: "pi_3MOJCNBbGkpBeTK81FqZHWHy",
  accountId: "bfc9503b-79f7-ec11-82e6-002248428616",
  flagged: false,
  paymentId: "239641aa-d95e-46c2-b767-8431d3f4c48d",
  tokenId: "10dbbf70-8f4c-4a27-8d5a-db127f5d93d0",
  isConfirmed: false,
  partnerId: "b35ec7bc-c2f8-ea11-a815-00224801c499",
  currencyCode: "USD",
  transactionStatus: "Pending"
};

exports.userModelResponse = {
  dateOfBirth: "1999-08-19",
  mobileNumber: "+8801114786654",
  twoFaMethod: "TOTP",
  userStatus: "Active",
  partnerId: "b35ec7bc-c2f8-ea11-a815-00224801c499",
  countryCode: "GB",
  created: "2022-08-19T05:15:17Z",
  emailVerified: true,
  latinFirstName: "RFT",
  contactId: "80f9bc14-3cf1-4516-859c-248278460787",
  latinLastName: "Test",
  preferredCardCurrency: "USD",
  postCode: "7878",
  preferredDisplayLanguage: "en",
  mobileValid: true,
  memberCode: "L700PXWY",
  lastName: "Test",
  firstName: "RFT",
  state: null,
  city: "Seattle",
  externalId: null,
  emailAddress: "rft-test@mailinator.com",
  mobileVerified: true,
  riskScoreStatus: "Complete",
  ledgerAllowed: true,
  addressLine2: "Flat 85 March Court, Warwick, Drive",
  province: null
};

exports.paymentProcessorTokenDDBResponse = {
  tokenId: "10dbbf70-8f4c-4a27-8d5a-db127f5d93d0",
  cardSaved: false,
  contactId: "80f9bc14-3cf1-4516-859c-248278460787",
  paymentProcessorId: "f3653bd8-8332-ec11-b6e6-002248418149",
  paymentProcessor: "Stripe",
  expiryMonth: "10",
  expiryYear: "2025",
  cardType: "MasterCard",
  cardNumber: "****************4444",
  cardLast4Digits: "4444",
  token: "tok_1M6Cs9LkdOyF8M9zFsGNcIjR",
  issuingCountry: "US"
};

exports.chargeSucceedWebhookBody = {
  id: "evt_3MOJCNBbGkpBeTK812YWAKjs",
  object: "event",
  api_version: "2020-08-27",
  created: 1673262453,
  data: {
    object: {
      id: "ch_3MOJCNBbGkpBeTK81JtI8Gf1",
      object: "charge",
      amount: 5000,
      amount_captured: 5000,
      amount_refunded: 0,
      application: null,
      application_fee: null,
      application_fee_amount: null,
      balance_transaction: "txn_3MOJCNBbGkpBeTK81DZu4VFe",
      calculated_statement_descriptor: "WWW.COINX.COM",
      captured: true,
      metadata: {
        transactionId: "239641aa-d95e-46c2-b767-8431d3f4c48d",
        transactionType: "LOAD"
      },
      created: 1673262451,
      currency: "jpy",
      customer: "cus_MvjopqDffRh902",
      description: null,
      destination: "acct_1M42LCBSRS5hXPqR",
      dispute: null,
      disputed: false,
      failure_balance_transaction: null,
      failure_code: null,
      failure_message: null,
      fraud_details: {},
      invoice: null,
      order: null,
      outcome: {
        network_status: "approved_by_network",
        reason: null,
        risk_level: "normal",
        risk_score: 36,
        seller_message: "Payment complete.",
        type: "authorized"
      },
      paid: true,
      payment_intent: "pi_3MOJCNBbGkpBeTK81FqZHWHy",
      payment_method: "card_1MBsKUBbGkpBeTK8QXx3eSrW",
      payment_method_details: {
        card: {
          brand: "mastercard",
          checks: {
            address_line1_check: "pass",
            address_postal_code_check: "pass",
            cvc_check: null
          },
          country: "US",
          exp_month: 11,
          exp_year: 2040,
          fingerprint: "0w1YnVwT2sfgw7MS",
          funding: "credit",
          installments: null,
          last4: "4444",
          mandate: null,
          network: "mastercard",
          three_d_secure: {
            authentication_flow: null,
            result: "attempt_acknowledged",
            result_reason: null,
            version: "1.0.2"
          }
        },
        type: "card"
      },
      statement_descriptor: null,
      statement_descriptor_suffix: null,
      status: "succeeded",
      transfer: "tr_3MOJCNBbGkpBeTK81mjDUtj0",
      transfer_data: {
        amount: 4250,
        destination: "acct_1M42LCBSRS5hXPqR"
      },
      transfer_group: "group_pi_3MOJCNBbGkpBeTK81FqZHWHy"
    }
  },
  pending_webhooks: 1,
  request: {
    id: null,
    idempotency_key: "pi_3MOJCNBbGkpBeTK81FqZHWHy-src_1MOJCNBbGkpBeTK8DtpJAqCG"
  },
  type: "charge.succeeded"
};

exports.paymentDDBForActivatingVirtualCardResponse = {
  amount: 10,
  contactId: "80f9bc14-3cf1-4516-859c-248278460787",
  feePercent: 0.15,
  paymentProcessorId: "f3653bd8-8332-ec11-b6e6-002248418149",
  fee: 1.5,
  paymentProcessor: "Stripe",
  transactionType: "LOAD",
  reference: "pi_3MOJCNBbGkpBeTK81FqZHWHy",
  accountId: "bfc9503b-79f7-ec11-82e6-002248428616",
  flagged: false,
  paymentId: "239641aa-d95e-46c2-b767-8431d3f4c48d",
  tokenId: "10dbbf70-8f4c-4a27-8d5a-db127f5d93d0",
  isConfirmed: false,
  partnerId: "b35ec7bc-c2f8-ea11-a815-00224801c499",
  currencyCode: "USD",
  transactionStatus: "Pending"
};

exports.chargeSucceedWebhookBodyForActivatingVirtualCard = {
  id: "evt_3MOJCNBbGkpBeTK812YWAKjs",
  object: "event",
  api_version: "2020-08-27",
  created: 1673262453,
  data: {
    object: {
      id: "ch_3MOJCNBbGkpBeTK81JtI8Gf1",
      object: "charge",
      amount: 1000,
      amount_captured: 1000,
      amount_refunded: 0,
      application: null,
      application_fee: null,
      application_fee_amount: null,
      balance_transaction: "txn_3MOJCNBbGkpBeTK81DZu4VFe",
      calculated_statement_descriptor: "WWW.COINX.COM",
      captured: true,
      created: 1673262451,
      currency: "jpy",
      customer: "cus_MvjopqDffRh902",
      description: null,
      destination: "acct_1M42LCBSRS5hXPqR",
      dispute: null,
      disputed: false,
      failure_balance_transaction: null,
      failure_code: null,
      failure_message: null,
      fraud_details: {},
      invoice: null,
      livemode: false,
      metadata: {
        transactionId: "239641aa-d95e-46c2-b767-8431d3f4c48d",
        transactionType: "LOAD",
        activateVirtualCard: true
      },
      on_behalf_of: null,
      order: null,
      outcome: {
        network_status: "approved_by_network",
        reason: null,
        risk_level: "normal",
        risk_score: 34,
        seller_message: "Payment complete.",
        type: "authorized"
      },
      transfer: "tr_3MOJCNBbGkpBeTK81mjDUtj0",
      transfer_data: {
        amount: 850,
        destination: "acct_1M42LCBSRS5hXPqR"
      },
      transfer_group: "group_pi_3MOJCNBbGkpBeTK81FqZHWHy",
      paid: true,
      payment_intent: "pi_3MOJCNBbGkpBeTK81FqZHWHy",
      payment_method: "card_1MBsKUBbGkpBeTK8QXx3eSrW",
      payment_method_details: {
        card: {
          brand: "mastercard",
          checks: {
            address_line1_check: "pass",
            address_postal_code_check: "pass",
            cvc_check: null
          },
          country: "US",
          exp_month: 11,
          exp_year: 2040,
          fingerprint: "0w1YnVwT2sfgw7MS",
          funding: "credit",
          installments: null,
          last4: "4444",
          mandate: null,
          network: "mastercard",
          three_d_secure: {
            authentication_flow: null,
            result: "attempt_acknowledged",
            result_reason: null,
            version: "1.0.2"
          },
          wallet: null
        },
        type: "card"
      },
      status: "succeeded"
    }
  },
  livemode: false,
  pending_webhooks: 1,
  request: {
    id: null,
    idempotency_key: "pi_3MOJCNBbGkpBeTK81FqZHWHy-src_1MOJCNBbGkpBeTK8DtpJAqCG"
  },
  type: "charge.succeeded"
};

exports.paymentDDBForChargeFailedWebhookResponse = {
  amount: 100,
  contactId: "80f9bc14-3cf1-4516-859c-248278460787",
  feePercent: 0.15,
  paymentProcessorId: "f3653bd8-8332-ec11-b6e6-002248418149",
  fee: 15,
  paymentProcessor: "Stripe",
  transactionType: "LOAD",
  reference: "pi_3MOJCNBbGkpBeTK81FqZHWHy",
  accountId: "bfc9503b-79f7-ec11-82e6-002248428616",
  flagged: false,
  paymentId: "56dc7930-c799-4ae5-ac48-98eab8aefacd",
  tokenId: "10dbbf70-8f4c-4a27-8d5a-db127f5d93d0",
  isConfirmed: false,
  partnerId: "b35ec7bc-c2f8-ea11-a815-00224801c499",
  currencyCode: "USD",
  transactionStatus: "Pending"
};

exports.chargeFailedWebhookBody = {
  id: "evt_3MMTZ5BbGkpBeTK80E9xfkwh",
  object: "event",
  api_version: "2020-08-27",
  created: 1672825643,
  data: {
    object: {
      id: "ch_3MMTZ5BbGkpBeTK80tUDC4EA",
      object: "charge",
      amount: 10000,
      amount_captured: 0,
      amount_refunded: 0,
      application: null,
      application_fee: null,
      application_fee_amount: null,
      balance_transaction: null,
      calculated_statement_descriptor: null,
      captured: false,
      created: 1672825642,
      currency: "jpy",
      customer: "cus_N6gHQjhOQXuUq4",
      description: null,
      destination: "acct_1M42LCBSRS5hXPqR",
      metadata: {
        transactionId: "56dc7930-c799-4ae5-ac48-98eab8aefacd",
        transactionType: "LOAD"
      },
      dispute: null,
      disputed: false,
      failure_balance_transaction: null,
      failure_code: "card_declined",
      failure_message: "Your card was declined.",
      fraud_details: {
        stripe_report: "fraudulent"
      },
      on_behalf_of: null,
      order: null,
      outcome: {
        network_status: "not_sent_to_network",
        reason: "merchant_blacklist",
        risk_level: "highest",
        risk_score: 89,
        seller_message: "Stripe blocked this payment.",
        type: "blocked"
      },
      paid: false,
      payment_intent: "pi_3MMTZ5BbGkpBeTK80JlzjfxQ",
      payment_method: "card_1MMTZ2BbGkpBeTK8ygt4oKMD",
      payment_method_details: {
        card: {
          brand: "visa",
          checks: {
            address_line1_check: "unavailable",
            address_postal_code_check: "unavailable",
            cvc_check: "unavailable"
          },
          country: "US",
          exp_month: 4,
          exp_year: 2025,
          fingerprint: "IQK3ssgB6T7LKqDJ",
          funding: "credit",
          installments: null,
          last4: "0019",
          mandate: null,
          network: "visa",
          three_d_secure: {
            authentication_flow: null,
            result: "attempt_acknowledged",
            result_reason: null,
            version: "1.0.2"
          },
          wallet: null
        },
        type: "card"
      },
      transfer_data: {
        amount: 8500,
        destination: "acct_1M42LCBSRS5hXPqR"
      },
      transfer_group: "group_pi_3MMTZ5BbGkpBeTK80JlzjfxQ",
      refunded: false,
      status: "failed"
    }
  },
  livemode: false,
  pending_webhooks: 1,
  request: {
    id: null,
    idempotency_key: "pi_3MMTZ5BbGkpBeTK80JlzjfxQ-src_1MMTZ5BbGkpBeTK8DiDfYIsB"
  },
  type: "charge.failed"
};
