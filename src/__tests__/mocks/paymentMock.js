exports.csUsPartnerDDBResponse = {
  name: "Club Swan (US)",
  regulatedEntity: "CoinX",
  partnerId: "b35ec7bc-c2f8-ea11-a815-00224801c499",
  upgradeCalculationMethod: "Delta",
  status: "Active"
};

exports.csPartnerDDBResponse = {
  name: "Club Swan",
  regulatedEntity: "Nvayo",
  partnerId: "3069a4cb-22df-4316-aeea-0e4f6d5daa8a",
  upgradeCalculationMethod: "Delta",
  status: "Active"
};

exports.paymentDDBStripePendingPaymentResponse = {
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

exports.paymentDDBStripeCompletePaymentResponse = {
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
  isConfirmed: true,
  partnerId: "b35ec7bc-c2f8-ea11-a815-00224801c499",
  currencyCode: "USD",
  transactionStatus: "Complete"
};

exports.paymentDDBStripeFailedPaymentResponse = {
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
  isConfirmed: true,
  partnerId: "b35ec7bc-c2f8-ea11-a815-00224801c499",
  currencyCode: "USD",
  transactionStatus: "Failed",
  chargeId: "ch_3MMTZ5BbGkpBeTK80tUDC4EA",
  avsCheck: "address_line1_check: pass, address_postal_code_check: unavailable",
  cvcCheck: "unchecked",
  failureCode: "card_declined;expired_card",
  failureReason:
    "Your card was declined.;not_sent_to_network;blocked;Stripe blocked this payment."
};

exports.paymentDDBApexxExpiredPaymentResponse = {
  reference: "710e2869-503b-420e-a641-700c891d1f60",
  createdAt: "2022-03-15T04:38:25.868Z",
  amount: 100,
  flagged: false,
  contactId: "80f9bc14-3cf1-4516-859c-24827846fc4a",
  paymentProcessorId: "f3653bd8-8332-ec11-b6e6-002248418149",
  paymentId: "710e2869-503b-420e-a641-700c891d1f60",
  paymentProcessorTokenId: "28302e22-14cf-420a-b9e4-e9ce325ca356",
  paymentProcessor: "Apexx",
  currencyCode: "USD",
  transactionStatus: "Pending",
  paymentType: "LOAD",
  isConfirmed: false
};

exports.paymentDDBForInvalidContactResponse = {
  reference: "710e2869-503b-420e-a641-700c89a5de8q",
  createdAt: new Date(),
  amount: 150,
  flagged: false,
  contactId: "80f9bc14-3cf1-4516-859c-248278460000",
  paymentProcessorId: "f3653bd8-8332-ec11-b6e6-002248418149",
  paymentId: "710e2869-503b-420e-a641-700c89a5de8q",
  paymentProcessorTokenId: "28302e22-14cf-420a-b9e4-e9ce12fafs36",
  paymentProcessor: "Apexx",
  currencyCode: "USD",
  transactionStatus: "Pending",
  transactionType: "LOAD",
  isConfirmed: false
};

exports.apexxModelCapturedPaymentResponse = {
  status: "CAPTURED"
};

exports.apexxModelFailedPaymentResponse = {
  status: "FAILED"
};

exports.paymentDDBApexxCapturedPaymentResponse = {
  reference: "710e2869-503b-420e-a641-1fe5d516b12d",
  createdAt: new Date(),
  amount: 60,
  flagged: false,
  contactId: "80f9bc14-3cf1-4516-859c-248278460c0f",
  paymentProcessorId: "f3653bd8-8332-ec11-b6e6-002248418149",
  paymentId: "710e2869-503b-420e-a641-1fe5d516b12d",
  paymentProcessorTokenId: "28302e22-14cf-420a-b9e4-e9ce123afc36",
  paymentProcessor: "Apexx",
  currencyCode: "USD",
  externalTransactionId: "163c2869-503b-53ce-a641-700c89a708f",
  transactionStatus: "Pending",
  transactionType: "LOAD",
  isConfirmed: false
};

exports.paymentFailedDDBResponse = {
  reference: "8afc2869-103b-a30e-764a-1fe5d516b9cd",
  createdAt: new Date(),
  amount: 56,
  flagged: false,
  contactId: "80f9bc14-3cf1-4516-859c-248278460c0f",
  paymentProcessorId: "f3653bd8-8332-ec11-b6e6-002248418149",
  paymentId: "8afc2869-103b-a30e-764a-1fe5d516b9cd",
  paymentProcessorTokenId: "16302e22-14cf-420a-b9e4-e9ce123afc36",
  paymentProcessor: "Apexx",
  currencyCode: "USD",
  externalTransactionId: "64fcd869-503b-53ce-a641-700c89a18fc",
  transactionStatus: "Failed",
  transactionType: "LOAD",
  isConfirmed: false
};

exports.paymentCorporateEwalletData = {
  planId: "807e7b1d-17a1-ed11-aad1-6045bd0e70ca",
  paymentReference: "CORPORATE_WALLET",
  paymentType: "SUBSCRIPTION",
  paymentMethod: "CORPORATE_WALLET",
  debitAmount: 7
};

exports.planDetails = {
  membershipId: "da419b1a-2f8c-44b2-bc40-64174b93a2ed",
  recurringFee: 10,
  price: 7,
  id: "807e7b1d-17a1-ed11-aad1-6045bd0e70ca"
};

exports.partnerDeatils = {
  legalName: "Seacret Black Card",
  configurationEnabled: true,
  corporateContactId: "c7f3221b-b572-4d0a-9a6c-3177642bccbe",
  partnerId: "da419b1a-2f8c-44b2-bc40-64174b93a2ed",
  corporateAccountId: "53461fc9-7da3-ed11-aad1-002248428cb2",
  configuration: {
    services: {
      subsPaymentCorpWallet: true,
    }
  }
};
