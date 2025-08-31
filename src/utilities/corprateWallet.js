const DDB = require("../models/DDB");

exports.getCorporateDetails = async (appCtx, partnerId) => {
  const {
    corporateAccountId,
    corporateContactId,
    configuration = {}
  } = await DDB.getPartnerById(appCtx, partnerId);
  return { corporateAccountId, corporateContactId, configuration };
};
