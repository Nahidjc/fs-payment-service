exports.getApexxCardIssuerCountry = (card, issuer_country) => {
  if (card && card.issuer && card.issuer.country_alpha2) {
    return card.issuer.country_alpha2;
  }
  return issuer_country;
};
